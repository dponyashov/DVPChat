import React from "react";
import { useTranslation } from "react-i18next";
import { ShieldCheck, Users } from "lucide-react";
import { type ChatItem } from "../types/chat.types";
import { ChatApiClient } from "../services/api.client";
import { UserAvatar } from "./UserAvatar";

interface ChatHeaderProps {
  chat: ChatItem;
  currentUserId: string;
  typingUser: string | null;
  apiClient: ChatApiClient;
  onOpenGroupSettings: () => void;
}

export const ChatHeader: React.FC<ChatHeaderProps> = ({
  chat,
  currentUserId,
  typingUser,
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

  return (
    <div className="ec-chat-header">
      <div className="ec-row">
        <UserAvatar
          displayName={title}
          avatarUrl={avatarUrl}
          apiClient={apiClient}
          size={36}
        />
        <div>
          <div className="ec-row">
            <strong>{title}</strong>
            {chat.type === "GROUP" && myMembership && (
              <span className="ec-role-badge">
                {t(`groupRoles.${myMembership.role}`)}
              </span>
            )}
          </div>
          {typingUser && (
            <div className="ec-typing">
              {typingUser} {t("common.typing")}
            </div>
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
      </div>
    </div>
  );
};
