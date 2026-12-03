import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Lock, Plus, Settings, Users } from "lucide-react";
import { type ChatItem, type UserProfile } from "../types/chat.types";

interface ChatSidebarProps {
  profile: UserProfile;
  chats: ChatItem[];
  activeChatId: string | null;
  onSelectChat: (chatId: string) => void;
  onOpenNewChat: () => void;
  onChangeLanguage: (lang: string) => void;
  onLockChat: () => void;
}

export const ChatSidebar: React.FC<ChatSidebarProps> = ({
  profile,
  chats,
  activeChatId,
  onSelectChat,
  onOpenNewChat,
  onChangeLanguage,
  onLockChat,
}) => {
  const { t } = useTranslation();
  const [showSettings, setShowSettings] = useState(false);

  return (
    <div
      style={{
        width: 280,
        borderRight: "1px solid #e5e7eb",
        display: "flex",
        flexDirection: "column",
        background: "#f9fafb",
      }}
    >
      <div
        style={{
          padding: 14,
          borderBottom: "1px solid #e5e7eb",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <strong>{t("chats.title")}</strong>
        <div style={{ display: "flex", gap: 6 }}>
          <button
            onClick={onOpenNewChat}
            title={t("chats.newPrivate")}
            style={{ padding: 6, cursor: "pointer" }}
          >
            <Plus size={18} />
          </button>
          <button
            onClick={() => setShowSettings(!showSettings)}
            title={t("settings.title")}
            style={{ padding: 6, cursor: "pointer" }}
          >
            <Settings size={18} />
          </button>
          <button
            onClick={onLockChat}
            title={t("encryption.lockChat")}
            style={{ padding: 6, cursor: "pointer", color: "#dc2626" }}
          >
            <Lock size={18} />
          </button>
        </div>
      </div>

      {showSettings && (
        <div
          style={{
            padding: 12,
            background: "#eff6ff",
            borderBottom: "1px solid #bfdbfe",
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
            {t("settings.language")}
          </div>
          <select
            value={profile.language}
            onChange={(e) => onChangeLanguage(e.target.value)}
            style={{ width: "100%", padding: 6, borderRadius: 6 }}
          >
            <option value="ru">{t("settings.languages.ru")}</option>
            <option value="en">{t("settings.languages.en")}</option>
          </select>
        </div>
      )}

      <div style={{ flex: 1, overflowY: "auto" }}>
        {chats.length === 0 ? (
          <div
            style={{
              padding: 20,
              textAlign: "center",
              color: "#6b7280",
              fontSize: 13,
            }}
          >
            {t("chats.noChats")}
          </div>
        ) : (
          chats.map((chat) => {
            const title =
              chat.type === "GROUP"
                ? chat.title
                : chat.members.find((m) => m.userId !== profile.id)?.user
                    .displayName;
            return (
              <div
                key={chat.id}
                onClick={() => onSelectChat(chat.id)}
                style={{
                  padding: "12px 14px",
                  cursor: "pointer",
                  background:
                    chat.id === activeChatId ? "#e0e7ff" : "transparent",
                  borderBottom: "1px solid #f3f4f6",
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                {chat.type === "GROUP" && <Users size={16} color="#4f46e5" />}
                <span
                  style={{ fontWeight: chat.id === activeChatId ? 600 : 400 }}
                >
                  {title}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
