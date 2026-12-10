import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Forward, Pencil, Reply, SmilePlus, Trash2 } from "lucide-react";

const REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🔥"];

interface MessageActionsBarProps {
  canEdit: boolean;
  canDelete: boolean;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onForward: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

export const MessageActionsBar: React.FC<MessageActionsBarProps> = ({
  canEdit,
  canDelete,
  onReact,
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
          onClick={() => {
            if (
              window.confirm(
                t(
                  "messages.confirmDelete",
                  "Вы действительно хотите удалить это сообщение?",
                ),
              )
            ) {
              onDelete();
            }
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
