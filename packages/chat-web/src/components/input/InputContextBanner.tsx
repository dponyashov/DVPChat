import React from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { type ForwardedPayload } from "../message/message.types";
import { type EditTarget, type ReplyTarget } from "./input.types";

interface InputContextBannerProps {
  replyTo: ReplyTarget | null;
  forwardTarget: ForwardedPayload | null;
  editTarget: EditTarget | null;
  onCancelReply: () => void;
  onCancelForward: () => void;
  onCancelEdit: () => void;
}

export const InputContextBanner: React.FC<InputContextBannerProps> = ({
  replyTo,
  forwardTarget,
  editTarget,
  onCancelReply,
  onCancelForward,
  onCancelEdit,
}) => {
  const { t } = useTranslation();

  if (!replyTo && !forwardTarget && !editTarget) return null;

  let title = "";
  let snippet = "";
  let onClose = () => {};

  if (editTarget) {
    title = t("messages.editing", "Редактирование");
    snippet =
      editTarget.currentText ||
      editTarget.forwardedMessage?.text ||
      t("messages.emptyComment", "Без комментария");
    onClose = onCancelEdit;
  } else if (forwardTarget) {
    title = forwardTarget.senderName
      ? `${t("messages.forwardedFrom", "Переслано от")} ${forwardTarget.senderName}`
      : t("messages.forwardedLabel", "Пересланное сообщение");
    snippet =
      forwardTarget.text ||
      forwardTarget.attachment?.fileName ||
      t("files.attachFile", "Вложение");
    onClose = onCancelForward;
  } else if (replyTo) {
    title = `${t("messages.replyTo", "Ответ для")} ${replyTo.senderName}`;
    snippet = replyTo.textSnippet;
    onClose = onCancelReply;
  }

  return (
    <div className="ec-reply-banner">
      <div className="ec-reply-banner-content">
        <strong>{title}</strong>
        <div className="ec-reply-banner-text">{snippet}</div>
      </div>
      <button type="button" className="ec-btn-icon" onClick={onClose}>
        <X size={16} />
      </button>
    </div>
  );
};
