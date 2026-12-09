import React from "react";
import { useTranslation } from "react-i18next";
import { Bell, BellOff, ShieldCheck, Users } from "lucide-react";
import { type ChatItem } from "../types/chat.types";
import { ChatApiClient } from "../services/api.client";
import { UserAvatar } from "./UserAvatar";
import { isChatMuted, toggleChatMute } from "../services/notification.service";

interface ChatHeaderProps {
  chat: ChatItem;
  currentUserId: string;
  typingUser: string | null;
  isPeerOnline?: boolean;
  apiClient: ChatApiClient;
  onOpenGroupSettings: () => void;
}

export const ChatHeader: React.FC<ChatHeaderProps> = ({
  chat,
  currentUserId,
  typingUser,
  isPeerOnline,
  apiClient,
  onOpenGroupSettings,
}) => {
  const { t } = useTranslation();
  const myMembership = chat.members.find((m) => m.userId === currentUserId);
  const peer =
    chat.type === "PRIVATE"
      ? chat.members.find((m) => m.userId !== currentUserId)?.user
      : null;
  const title =
    chat.type === "GROUP" ? chat.title || "Group" : peer?.displayName || "User";
  const avatarUrl = chat.type === "GROUP" ? chat.avatarUrl : peer?.avatarUrl;

  const [muted, setMuted] = React.useState(() => isChatMuted(chat.id));

  React.useEffect(() => {
    setMuted(isChatMuted(chat.id));
  }, [chat.id]);

  return (
    <div className="ec-chat-header">
      <div className="ec-row">
        <div className="ec-avatar-wrap">
          <UserAvatar
            displayName={title}
            avatarUrl={avatarUrl}
            apiClient={apiClient}
            size={36}
          />
          {chat.type === "PRIVATE" && isPeerOnline && (
            <span className="ec-online-dot" />
          )}
        </div>

        <div>
          <div className="ec-row">
            <strong>{title}</strong>
            {chat.type === "GROUP" && myMembership && (
              <span className="ec-role-badge">
                {t(`groupRoles.${myMembership.role}`)}
              </span>
            )}
          </div>

          {typingUser ? (
            <div className="ec-typing">
              {typingUser} {t("common.typing")}
            </div>
          ) : (
            chat.type === "PRIVATE" &&
            isPeerOnline && (
              <div className="ec-online-text">{t("common.online")}</div>
            )
          )}
        </div>
      </div>

      <div className="ec-row">
        <div className="ec-e2e-badge">
          <ShieldCheck size={16} />
          <span>E2EE</span>
        </div>

        {chat.type === "GROUP" && (
          <button
            type="button"
            onClick={onOpenGroupSettings}
            className="ec-members-btn"
          >
            <Users size={16} />
            <span>{chat.members.length}</span>
          </button>
        )}
        <button
          type="button"
          className="ec-btn-icon"
          title={
            muted
              ? t("chats.unmute", "Включить уведомления")
              : t("chats.mute", "Отключить уведомления")
          }
          onClick={() => setMuted(toggleChatMute(chat.id))}
        >
          {muted ? <BellOff size={16} color="#9ca3af" /> : <Bell size={16} />}
        </button>
      </div>
    </div>
  );
};
