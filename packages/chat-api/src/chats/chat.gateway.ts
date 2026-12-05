import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from '@nestjs/websockets';
import { UseGuards } from '@nestjs/common';
import { Server, Socket } from 'socket.io';
import { MemberRole, type User } from '../generated/prisma/client';
import { MultiOAuthService } from '../auth/multi-oauth.service';
import { WsAuthGuard } from '../auth/ws-auth.guard';
import { PrismaService } from '../prisma/prisma.service';

interface SendMessagePayload {
  chatId: string;
  ciphertext: string;
  iv: string;
  clientMessageId?: string;
}

@WebSocketGateway({
  cors: {
    origin: true, // В проде берется из настроек CORS
    credentials: true,
  },
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  // Храним счетчик активных вкладок/устройств пользователя для точного статуса Online
  private onlineUsers = new Map<string, number>();

  constructor(
    private readonly authService: MultiOAuthService,
    private readonly prisma: PrismaService,
  ) {}

  // 1. Обработка подключения клиента
  async handleConnection(client: Socket) {
    try {
      const token =
        client.handshake.auth?.token ||
        client.handshake.headers?.authorization?.split(' ')[1];

      if (!token) {
        client.disconnect();
        return;
      }

      const user = await this.authService.validateTokenAndGetUser(token);
      client.data.user = user;

      // Персональная комната для системных уведомлений (например, "вас добавили в новую группу")
      await client.join(`user:${user.id}`);

      // Подключаем сокет ко всем комнатам чатов, в которых состоит пользователь
      const memberships = await this.prisma.chatMember.findMany({
        where: { userId: user.id },
        select: { chatId: true },
      });
      for (const m of memberships) {
        await client.join(`chat:${m.chatId}`);
      }

      // Обновляем статус Online
      const connections = (this.onlineUsers.get(user.id) || 0) + 1;
      this.onlineUsers.set(user.id, connections);
      if (connections === 1) {
        this.server.emit('user:status', { userId: user.id, status: 'online' });
      }
      // Отправляем только что подключившемуся клиенту список всех, кто сейчас в сети
      client.emit('users:online_list', Array.from(this.onlineUsers.keys()));
    } catch {
      client.disconnect();
    }
  }

  // 2. Обработка отключения клиента
  handleDisconnect(client: Socket) {
    const user: User | undefined = client.data.user;
    if (!user) return;

    const connections = (this.onlineUsers.get(user.id) || 1) - 1;
    if (connections <= 0) {
      this.onlineUsers.delete(user.id);
      this.server.emit('user:status', { userId: user.id, status: 'offline' });
    } else {
      this.onlineUsers.set(user.id, connections);
    }
  }

  // 3. Отправка зашифрованного сообщения
  @UseGuards(WsAuthGuard)
  @SubscribeMessage('message:send')
  async handleSendMessage(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: SendMessagePayload,
  ) {
    const user: User = client.data.user;

    if (!payload.chatId || !payload.ciphertext || !payload.iv) {
      throw new WsException('Invalid message payload');
    }

    // Проверяем членство и права доступа в чате
    const membership = await this.prisma.chatMember.findUnique({
      where: {
        chatId_userId: { chatId: payload.chatId, userId: user.id },
      },
    });

    if (!membership) {
      throw new WsException('You are not a member of this chat');
    }

    // Разграничение полномочий: запрещаем отправку для роли READONLY
    if (membership.role === MemberRole.READONLY) {
      throw new WsException('You have read-only permissions in this chat');
    }

    // Сохраняем зашифрованное сообщение в БД и обновляем время активности чата
    const [message] = await this.prisma.$transaction([
      this.prisma.message.create({
        data: {
          chatId: payload.chatId,
          senderId: user.id,
          ciphertext: payload.ciphertext,
          iv: payload.iv,
        },
        include: {
          sender: { select: { id: true, displayName: true, avatarUrl: true } },
        },
      }),
      this.prisma.chat.update({
        where: { id: payload.chatId },
        data: { updatedAt: new Date() },
      }),
      // Отправитель автоматически прочитал свои сообщения до текущего момента
      this.prisma.chatMember.update({
        where: { chatId_userId: { chatId: payload.chatId, userId: user.id } },
        data: { lastReadAt: new Date() },
      }),
    ]);

    // Рассылаем сообщение вместе с clientMessageId для склейки оптимистичного UI
    this.server.to(`chat:${payload.chatId}`).emit('message:new', {
      ...message,
      clientMessageId: payload.clientMessageId,
    });

    // Сбрасываем индикатор "печатает..." у всех в комнате
    client.to(`chat:${payload.chatId}`).emit('chat:typing', {
      chatId: payload.chatId,
      userId: user.id,
      displayName: user.displayName,
      isTyping: false,
    });

    // Рассылаем сообщение всем участникам комнаты чата
    this.server.to(`chat:${payload.chatId}`).emit('message:new', message);

    return { status: 'ok', messageId: message.id };
  }

  // 4. Индикатор набора текста ("печатает...")
  @UseGuards(WsAuthGuard)
  @SubscribeMessage('chat:typing')
  handleTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { chatId: string; isTyping: boolean },
  ) {
    const user: User = client.data.user;
    // Отправляем всем в комнате, кроме самого отправителя
    client.to(`chat:${data.chatId}`).emit('chat:typing', {
      chatId: data.chatId,
      userId: user.id,
      displayName: user.displayName,
      isTyping: data.isTyping,
    });
  }

  // 5. Подключение к новой комнате (вызывается фронтендом после создания нового чата)
  @UseGuards(WsAuthGuard)
  @SubscribeMessage('chat:join')
  async handleJoinRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { chatId: string },
  ) {
    const user: User = client.data.user;
    const membership = await this.prisma.chatMember.findUnique({
      where: { chatId_userId: { chatId: data.chatId, userId: user.id } },
    });

    if (membership) {
      await client.join(`chat:${data.chatId}`);
    }
  }

  @UseGuards(WsAuthGuard)
  @SubscribeMessage('chat:read')
  async handleMarkAsRead(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { chatId: string },
  ) {
    const user: User = client.data.user;
    if (!data.chatId) return;

    const readAt = new Date();
    await this.prisma.chatMember.updateMany({
      where: { chatId: data.chatId, userId: user.id },
      data: { lastReadAt: readAt },
    });

    // Уведомляем остальных участников чата, что пользователь прочитал сообщения до readAt
    client.to(`chat:${data.chatId}`).emit('chat:read_receipt', {
      chatId: data.chatId,
      userId: user.id,
      lastReadAt: readAt.toISOString(),
    });
  }
}
