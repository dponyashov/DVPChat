import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Forward,
  Pencil,
  Pin,
  PinOff,
  Reply,
  SmilePlus,
  Trash2,
} from "lucide-react";
import { showConfirmDialog } from "../ConfirmModalHost";

const REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🔥"];

interface MessageActionsBarProps {
  canPin: boolean;
  isPinned: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onReact: (emoji: string) => void;
  onPin: () => void;
  onReply: () => void;
  onForward: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export const MessageActionsBar: React.FC<MessageActionsBarProps> = ({
  canPin,
  isPinned,
  canEdit,
  canDelete,
  onReact,
  onPin,
  onReply,
  onForward,
  onEdit,
  onDelete,
}) => {
  const { t } = useTranslation();
  const [showPicker, setShowPicker] = useState(false);

  return (
    <div className="ec-msg-actions">
      <button
        type="button"
        className="ec-msg-action-btn"
        title={t("messages.react", "Реакция")}
        onClick={() => setShowPicker((v) => !v)}
      >
        <SmilePlus size={14} />
      </button>

      {canPin && (
        <button
          type="button"
          className="ec-msg-action-btn"
          title={
            isPinned
              ? t("messages.unpinMessage", "Открепить сообщение")
              : t("messages.pinMessage", "Закрепить сообщение")
          }
          onClick={onPin}
        >
          {isPinned ? <PinOff size={14} color="#2563eb" /> : <Pin size={14} />}
        </button>
      )}

      <button
        type="button"
        className="ec-msg-action-btn"
        title={t("messages.reply", "Ответить")}
        onClick={onReply}
      >
        <Reply size={14} />
      </button>

      <button
        type="button"
        className="ec-msg-action-btn"
        title={t("messages.forward", "Переслать")}
        onClick={onForward}
      >
        <Forward size={14} />
      </button>

      {canEdit && (
        <button
          type="button"
          className="ec-msg-action-btn"
          title={t("messages.edit", "Редактировать")}
          onClick={onEdit}
        >
          <Pencil size={14} />
        </button>
      )}

      {canDelete && (
        <button
          type="button"
          className="ec-msg-action-btn danger"
          title={t("messages.delete", "Удалить")}
          onClick={async () => {
            const confirmed = await showConfirmDialog({
              title: t("messages.delete", "Удаление сообщения"),
              message: t(
                "messages.confirmDelete",
                "Вы действительно хотите удалить это сообщение?",
              ),
              confirmText: t("messages.delete", "Удалить"),
              danger: true,
            });
            if (confirmed) onDelete();
          }}
        >
          <Trash2 size={14} />
        </button>
      )}

      {showPicker && (
        <div className="ec-reaction-picker">
          {REACTION_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className="ec-emoji-btn"
              onClick={() => {
                onReact(emoji);
                setShowPicker(false);
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
