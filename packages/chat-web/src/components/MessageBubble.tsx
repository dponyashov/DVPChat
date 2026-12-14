import React from "react";
import { useTranslation } from "react-i18next";
import {
  Check,
  CheckCheck,
  Clock,
  Download,
  FileText,
  Forward,
} from "lucide-react";
import { ChatCryptoService } from "@chat/core";
import { ChatApiClient } from "../services/api.client";
import { UserAvatar } from "./UserAvatar";
import { openImagePreview } from "./ImageLightboxModal";
import { showAlertDialog } from "./ConfirmModalHost";
import { type EditTarget, type ReplyTarget } from "./MessageInput";
import {
  type AttachmentMeta,
  type ForwardData,
  type RawMessage,
} from "./message/message.types";
import { useDecryptedMessage } from "./message/useDecryptedMessage";
import { MessageActionsBar } from "./message/MessageActionsBar";
import { MessageReactionsBar } from "./message/MessageReactionsBar";

export * from "./message/message.types";

interface MessageBubbleProps {
  message: RawMessage;
  currentUserId: string;
  isOwn: boolean;
  canPin: boolean;
  isPinned: boolean;
  canDelete?: boolean;
  chatAesKey: CryptoKey;
  cryptoService: ChatCryptoService;
  apiClient: ChatApiClient;
  isRead?: boolean;
  onPin: () => void;
  onReply: (target: ReplyTarget) => void;
  onEdit: (target: EditTarget) => void;
  onDelete: (messageId: string) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onForward: (data: ForwardData) => void;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  currentUserId,
  isOwn,
  canPin,
  isPinned,
  canDelete = isOwn,
  chatAesKey,
  cryptoService,
  apiClient,
  isRead,
  onPin,
  onReply,
  onEdit,
  onDelete,
  onToggleReaction,
  onForward,
}) => {
  const { t } = useTranslation();
  const {
    text,
    attachment,
    replyTo,
    forwardedMessage,
    decryptedImageUrl,
    forwardedImageUrl,
    decryptError,
  } = useDecryptedMessage(message, chatAesKey, cryptoService, apiClient);

  const downloadAttachment = async (meta: AttachmentMeta) => {
    try {
      const { downloadUrl } = await apiClient.request<{ downloadUrl: string }>(
        `/api/files/download-url?key=${encodeURIComponent(meta.objectKey)}`,
      );
      const res = await fetch(downloadUrl);
      const blob = await cryptoService.decryptFile(
        await res.arrayBuffer(),
        meta.fileKey,
        meta.fileIv,
        meta.mimeType,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = meta.fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      await showAlertDialog(t("common.error"));
    }
  };

  const replySnippet =
    text.slice(0, 80) ||
    forwardedMessage?.text.slice(0, 80) ||
    attachment?.fileName ||
    forwardedMessage?.attachment?.fileName ||
    "Вложение";

  return (
    <div className={`ec-msg-row ${isOwn ? "own" : ""}`}>
      {!isOwn && (
        <UserAvatar
          displayName={message.sender.displayName}
          avatarUrl={message.sender.avatarUrl}
          apiClient={apiClient}
          size={30}
        />
      )}

      <div className="ec-msg-col">
        {!isOwn && (
          <span className="ec-msg-sender">{message.sender.displayName}</span>
        )}

        <div className="ec-msg-bubble-wrap">
          <div className="ec-msg-bubble">
            {message.isDeleted ? (
              <span className="ec-msg-deleted">
                🚫 {t("messages.deleted", "Сообщение удалено")}
              </span>
            ) : decryptError ? (
              <span>🔒 Encrypted message</span>
            ) : (
              <>
                {forwardedMessage && (
                  <div className="ec-forwarded-box">
                    <div className="ec-msg-forwarded">
                      <Forward size={12} />
                      <span>
                        {forwardedMessage.senderName ? (
                          <>
                            {t("messages.forwardedFrom", "Переслано от")}{" "}
                            <strong>{forwardedMessage.senderName}</strong>
                          </>
                        ) : (
                          t("messages.forwardedLabel", "Пересланное сообщение")
                        )}
                      </span>
                    </div>

                    {forwardedImageUrl && (
                      <img
                        src={forwardedImageUrl}
                        alt={forwardedMessage.attachment?.fileName}
                        className="ec-msg-image"
                        style={{ cursor: "zoom-in" }}
                        onClick={() =>
                          openImagePreview(
                            forwardedImageUrl,
                            forwardedMessage.attachment?.fileName,
                          )
                        }
                      />
                    )}

                    {forwardedMessage.attachment &&
                      !forwardedMessage.attachment.mimeType.startsWith(
                        "image/",
                      ) && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadAttachment(forwardedMessage.attachment!)
                          }
                          className="ec-msg-file-btn"
                        >
                          <FileText size={18} />
                          <span>{forwardedMessage.attachment.fileName}</span>
                          <Download size={16} />
                        </button>
                      )}

                    {forwardedMessage.text && (
                      <div className="ec-msg-text">{forwardedMessage.text}</div>
                    )}
                  </div>
                )}

                {replyTo && (
                  <div className="ec-msg-quote">
                    <div className="ec-msg-quote-author">
                      {replyTo.senderName}
                    </div>
                    <div className="ec-msg-quote-text">
                      {replyTo.textSnippet}
                    </div>
                  </div>
                )}

                {decryptedImageUrl && (
                  <img
                    src={decryptedImageUrl}
                    alt={attachment?.fileName}
                    className="ec-msg-image"
                    style={{ cursor: "zoom-in" }}
                    onClick={() =>
                      openImagePreview(decryptedImageUrl, attachment?.fileName)
                    }
                  />
                )}

                {attachment && !attachment.mimeType.startsWith("image/") && (
                  <button
                    type="button"
                    onClick={() => downloadAttachment(attachment)}
                    className="ec-msg-file-btn"
                  >
                    <FileText size={18} />
                    <span>{attachment.fileName}</span>
                    <Download size={16} />
                  </button>
                )}

                {text && <div className="ec-msg-text">{text}</div>}
              </>
            )}

            <div className="ec-msg-time">
              {message.isEdited && !message.isDeleted && (
                <span className="ec-msg-edited">
                  {t("messages.edited", "изм.")}
                </span>
              )}
              <span>
                {new Date(message.createdAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
              {isOwn && !message.isDeleted && (
                <>
                  {message.status === "sending" ? (
                    <Clock size={12} />
                  ) : isRead ? (
                    <CheckCheck size={14} color="#93c5fd" />
                  ) : (
                    <Check size={14} />
                  )}
                </>
              )}
            </div>
          </div>

          {!message.isDeleted && !decryptError && (
            <MessageActionsBar
              canPin={canPin}
              isPinned={isPinned}
              canEdit={Boolean(
                isOwn && (text || attachment || forwardedMessage),
              )}
              canDelete={canDelete}
              onReact={(emoji) => onToggleReaction(message.id, emoji)}
              onPin={onPin}
              onReply={() =>
                onReply({
                  id: message.id,
                  senderName: message.sender.displayName,
                  textSnippet: replySnippet,
                })
              }
              onForward={() =>
                onForward({
                  text: forwardedMessage ? forwardedMessage.text : text,
                  attachment: forwardedMessage
                    ? forwardedMessage.attachment
                    : attachment || undefined,
                  originalAuthorName:
                    forwardedMessage?.senderName || message.sender.displayName,
                })
              }
              onEdit={() =>
                onEdit({
                  id: message.id,
                  currentText: text,
                  attachment: attachment || undefined,
                  replyTo,
                  forwardedMessage,
                })
              }
              onDelete={() => onDelete(message.id)}
            />
          )}
        </div>

        {!message.isDeleted && (
          <MessageReactionsBar
            reactions={message.reactions}
            currentUserId={currentUserId}
            onToggle={(emoji) => onToggleReaction(message.id, emoji)}
          />
        )}
      </div>
    </div>
  );
};
