import React from "react";
import { Users } from "lucide-react";
import { type ChatItem } from "../types/chat.types";
import { ChatApiClient } from "../services/api.client";
import { UserAvatar } from "./UserAvatar";

interface ChatListItemProps {
  chat: ChatItem;
  currentUserId: string;
  isActive: boolean;
  apiClient: ChatApiClient;
  isOnline?: boolean;
  onSelect: (chatId: string) => void;
}

export const ChatListItem: React.FC<ChatListItemProps> = ({
  chat,
  currentUserId,
  isActive,
  apiClient,
  isOnline,
  onSelect,
}) => {
  const peer =
    chat.type === "PRIVATE"
      ? chat.members.find((m) => m.userId !== currentUserId)?.user
      : null;
  const title =
    chat.type === "GROUP" ? chat.title || "Group" : peer?.displayName || "User";
  const avatarUrl = chat.type === "GROUP" ? chat.avatarUrl : peer?.avatarUrl;
  const unread = chat.unreadCount || 0;

  return (
    <div
      onClick={() => onSelect(chat.id)}
      className={`ec-chat-item ${isActive ? "active" : ""}`}
    >
      <div className="ec-avatar-wrap">
        <UserAvatar
          displayName={title}
          avatarUrl={avatarUrl}
          apiClient={apiClient}
          size={36}
        />
        {chat.type === "PRIVATE" && isOnline && (
          <span className="ec-online-dot" />
        )}
      </div>

      <div className="ec-row ec-truncate" style={{ flex: 1 }}>
        {chat.type === "GROUP" && <Users size={14} color="#4f46e5" />}
        <span className="ec-truncate">{title}</span>
      </div>
      {unread > 0 && !isActive && (
        <span className="ec-unread-badge">{unread > 99 ? "99+" : unread}</span>
      )}
    </div>
  );
};
