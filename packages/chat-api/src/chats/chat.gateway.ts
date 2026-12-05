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
import { ChatType, MemberRole, type User } from '../generated/prisma/client';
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
    origin: true,
    credentials: true,
  },
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  server: Server;

  // Счётчик активных соединений пользователя (вкладки браузера / мобильные устройства)
  private onlineUsers = new Map<string, number>();

  constructor(
    private readonly authService: MultiOAuthService,
    private readonly prisma: PrismaService,
  ) {}

  // 1. Подключение клиента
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

      // Персональная комната пользователя
      await client.join(`user:${user.id}`);

      // Подключаем сокет ко всем комнатам чатов пользователя
      const memberships = await this.prisma.chatMember.findMany({
        where: { userId: user.id },
        select: { chatId: true },
      });
      for (const m of memberships) {
        await client.join(`chat:${m.chatId}`);
      }

      // Отправляем подключившемуся клиенту актуальный список тех, кто онлайн
      client.emit('users:online_list', Array.from(this.onlineUsers.keys()));

      // Обновляем статус Online для остальных
      const connections = (this.onlineUsers.get(user.id) || 0) + 1;
      this.onlineUsers.set(user.id, connections);
      if (connections === 1) {
        this.server.emit('user:status', { userId: user.id, status: 'online' });
      }
    } catch {
      client.disconnect();
    }
  }

  // 2. Отключение клиента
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

    // Проверяем членство и права доступа
    const membership = await this.prisma.chatMember.findUnique({
      where: {
        chatId_userId: { chatId: payload.chatId, userId: user.id },
      },
      include: { chat: true },
    });

    if (!membership) {
      throw new WsException('You are not a member of this chat');
    }

    // Запрещаем отправку для роли READONLY
    if (membership.role === MemberRole.READONLY) {
      throw new WsException('You have read-only permissions in this chat');
    }

    const now = new Date();

    // Сохраняем сообщение, обновляем время чата и отметку прочтения отправителя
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
        data: { updatedAt: now },
      }),
      this.prisma.chatMember.update({
        where: { chatId_userId: { chatId: payload.chatId, userId: user.id } },
        data: { lastReadAt: now },
      }),
    ]);

    // Рассылаем сообщение всем участникам комнаты чата
    this.server.to(`chat:${payload.chatId}`).emit('message:new', {
      ...message,
      clientMessageId: payload.clientMessageId,
    });

    // Автоматически сбрасываем индикатор "печатает..."
    client.to(`chat:${payload.chatId}`).emit('chat:typing', {
      chatId: payload.chatId,
      userId: user.id,
      displayName: user.displayName,
      isTyping: false,
    });

    // Асинхронно отправляем Push-уведомления офлайн-участникам (не блокируя ответ сокета)
    this.sendPushToOfflineMembers(membership.chat, user, message.id).catch(
      (err) => console.error('Push notification error:', err),
    );

    return { status: 'ok', messageId: message.id };
  }

  // 4. Отметка о прочтении сообщений
  @UseGuards(WsAuthGuard)
  @SubscribeMessage('chat:read')
  async handleMarkAsRead(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { chatId: string },
  ) {
    const user: User = client.data.user;
    if (!data?.chatId) return;

    const readAt = new Date();
    await this.prisma.chatMember.updateMany({
      where: { chatId: data.chatId, userId: user.id },
      data: { lastReadAt: readAt },
    });

    client.to(`chat:${data.chatId}`).emit('chat:read_receipt', {
      chatId: data.chatId,
      userId: user.id,
      lastReadAt: readAt.toISOString(),
    });
  }

  // 5. Индикатор набора текста ("печатает...")
  @UseGuards(WsAuthGuard)
  @SubscribeMessage('chat:typing')
  handleTyping(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { chatId: string; isTyping: boolean },
  ) {
    const user: User = client.data.user;
    if (!data?.chatId) return;

    client.to(`chat:${data.chatId}`).emit('chat:typing', {
      chatId: data.chatId,
      userId: user.id,
      displayName: user.displayName,
      isTyping: data.isTyping,
    });
  }

  // 6. Подключение сокета к комнате нового чата
  @UseGuards(WsAuthGuard)
  @SubscribeMessage('chat:join')
  async handleJoinRoom(
    @ConnectedSocket() client: Socket,
    @MessageBody() data: { chatId: string },
  ) {
    const user: User = client.data.user;
    if (!data?.chatId) return;

    const membership = await this.prisma.chatMember.findUnique({
      where: { chatId_userId: { chatId: data.chatId, userId: user.id } },
    });

    if (membership) {
      await client.join(`chat:${data.chatId}`);
    }
  }

  // Вспомогательный метод отправки E2EE-безопасных Push-уведомлений через Expo Push API
  private async sendPushToOfflineMembers(
    chat: { id: string; type: ChatType; title: string | null },
    sender: User,
    messageId: string,
  ) {
    const members = await this.prisma.chatMember.findMany({
      where: {
        chatId: chat.id,
        userId: { not: sender.id },
      },
      select: { userId: true },
    });

    const offlineUserIds = members
      .map((m) => m.userId)
      .filter((id) => !this.onlineUsers.has(id));

    if (offlineUserIds.length === 0) return;

    const devices = await this.prisma.userDevice.findMany({
      where: { userId: { in: offlineUserIds } },
    });

    if (devices.length === 0) return;

    const notifications = devices.map((device) => ({
      to: device.pushToken,
      sound: 'default',
      title:
        chat.type === ChatType.GROUP
          ? chat.title || 'Групповой чат'
          : sender.displayName,
      body:
        chat.type === ChatType.GROUP
          ? `${sender.displayName}: новое сообщение`
          : 'Новое сообщение',
      data: { chatId: chat.id, messageId },
    }));

    await fetch('https://exp.host', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(notifications),
    });
  }
}
