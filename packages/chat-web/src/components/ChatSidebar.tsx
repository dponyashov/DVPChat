import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Lock, LogOut, Plus, Settings } from "lucide-react";
import { type ChatItem, type UserProfile } from "../types/chat.types";
import { ChatApiClient } from "../services/api.client";
import { ProfileSettingsPanel } from "./ProfileSettingsPanel";
import { ChatListItem } from "./ChatListItem";

interface ChatSidebarProps {
  profile: UserProfile;
  chats: ChatItem[];
  activeChatId: string | null;
  onlineUserIds: Set<string>;
  apiClient: ChatApiClient;
  onSelectChat: (chatId: string) => void;
  onOpenNewChat: () => void;
  onUpdateProfile: (data: {
    displayName?: string;
    language?: string;
  }) => Promise<void>;
  onLockChat: () => void;
  onLogout?: () => void;
  onUploadAvatar: (file: File) => Promise<void>;
  onClearAvatar: () => Promise<void>;
  pinnedChatIds: string[];
  onTogglePinChat: (chatId: string) => void;
}

export const ChatSidebar: React.FC<ChatSidebarProps> = ({
  profile,
  chats,
  activeChatId,
  onlineUserIds,
  apiClient,
  onSelectChat,
  onOpenNewChat,
  onUpdateProfile,
  onUploadAvatar,
  onLockChat,
  onLogout,
  onClearAvatar,
  pinnedChatIds,
  onTogglePinChat,
}) => {
  const { t } = useTranslation();
  const [showSettings, setShowSettings] = useState(false);

  const handleLogoutClick = () => {
    onLockChat(); // Очищаем ключи E2EE из IndexedDB перед выходом
    onLogout?.();
  };

  return (
    <div className="ec-sidebar">
      <div className="ec-sidebar-header">
        <strong>{t("chats.title")}</strong>
        <div className="ec-sidebar-actions">
          <button
            type="button"
            onClick={onOpenNewChat}
            title={t("chats.newPrivate")}
            className="ec-btn-icon"
          >
            <Plus size={18} />
          </button>
          <button
            type="button"
            onClick={() => setShowSettings(!showSettings)}
            title={t("settings.title")}
            className="ec-btn-icon"
          >
            <Settings size={18} />
          </button>
          {profile.hasCustomPin && (
            <button
              type="button"
              onClick={onLockChat}
              title={t("encryption.lockChat")}
              className="ec-btn-icon ec-btn-icon-danger"
            >
              <Lock size={18} />
            </button>
          )}
          {onLogout && (
            <button
              type="button"
              onClick={handleLogoutClick}
              title={t("auth.logout")}
              className="ec-btn-icon ec-btn-icon-danger"
            >
              <LogOut size={18} />
            </button>
          )}
        </div>
      </div>

      {showSettings && (
        <ProfileSettingsPanel
          profile={profile}
          apiClient={apiClient}
          onUpdateProfile={onUpdateProfile}
          onUploadAvatar={onUploadAvatar}
          onClearAvatar={onClearAvatar}
        />
      )}

      <div className="ec-chat-list">
        {chats.length === 0 ? (
          <div className="ec-empty-hint">{t("chats.noChats")}</div>
        ) : (
          chats.map((chat) => {
            const peerId =
              chat.type === "PRIVATE"
                ? chat.members.find((m) => m.userId !== profile.id)?.userId
                : undefined;

            return (
              <ChatListItem
                key={chat.id}
                chat={chat}
                currentUserId={profile.id}
                isActive={chat.id === activeChatId}
                isOnline={peerId ? onlineUserIds.has(peerId) : false}
                apiClient={apiClient}
                onSelect={onSelectChat}
                isPinned={pinnedChatIds.includes(chat.id)}
                onTogglePin={onTogglePinChat}
              />
            );
          })
        )}
      </div>
    </div>
  );
};
