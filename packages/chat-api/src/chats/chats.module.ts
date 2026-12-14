import { Module } from '@nestjs/common';
import { ChatsController } from './chats.controller';
import { ChatsService } from './chats.service';
import { ChatGateway } from './chat.gateway';
import { ChatMembershipService } from './services/chat-membership.service';
import { ChatMessagesService } from './services/chat-messages.service';
import { ChatRoomsService } from './services/chat-rooms.service';

@Module({
  controllers: [ChatsController],
  providers: [
    ChatsService,
    ChatGateway,
    ChatMembershipService,
    ChatMessagesService,
    ChatRoomsService,
  ],
  exports: [ChatsService, ChatGateway],
})
export class ChatsModule {}
