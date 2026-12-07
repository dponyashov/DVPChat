import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { type ChatItem } from "../types/chat.types";
import { type ForwardData } from "./MessageBubble";

interface ForwardModalProps {
  chats: ChatItem[];
  currentUserId: string;
  forwardData: ForwardData;
  onClose: () => void;
  onConfirmForward: (
    targetChat: ChatItem,
    data: ForwardData,
    includeAuthor: boolean,
  ) => Promise<void>;
}

export const ForwardModal: React.FC<ForwardModalProps> = ({
  chats,
  currentUserId,
  forwardData,
  onClose,
  onConfirmForward,
}) => {
  const { t } = useTranslation();
  const [includeAuthor, setIncludeAuthor] = useState(true);
  const [sending, setSending] = useState(false);

  const getChatDisplayTitle = (chat: ChatItem) => {
    if (chat.type === "GROUP") return chat.title || "Group";
    const peer = chat.members.find((m) => m.userId !== currentUserId);
    return peer?.user.displayName || "Private Chat";
  };

  const handleSelectChat = async (chat: ChatItem) => {
    if (sending) return;
    setSending(true);
    try {
      await onConfirmForward(chat, forwardData, includeAuthor);
      onClose();
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="ec-modal-overlay" onClick={onClose}>
      <div className="ec-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ec-modal-header">
          <strong>{t("messages.forwardTitle", "Переслать сообщение")}</strong>
          <button type="button" className="ec-btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <label className="ec-row" style={{ cursor: "pointer", fontSize: 13 }}>
          <input
            type="checkbox"
            checked={includeAuthor}
            onChange={(e) => setIncludeAuthor(e.target.checked)}
          />
          <span>
            {t("messages.includeAuthor", "Показывать автора")} (
            {forwardData.originalAuthorName})
          </span>
        </label>

        <div className="ec-modal-list">
          {chats.map((chat) => (
            <div
              key={chat.id}
              className="ec-modal-row selectable"
              onClick={() => handleSelectChat(chat)}
            >
              <span>{getChatDisplayTitle(chat)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
