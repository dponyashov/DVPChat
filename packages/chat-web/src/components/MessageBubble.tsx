import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Check,
  CheckCheck,
  Clock,
  Download,
  FileText,
  Forward,
  Pencil,
  Reply,
  SmilePlus,
  Trash2,
} from "lucide-react";
import { ChatCryptoService } from "@chat/core";
import { ChatApiClient } from "../services/api.client";
import { UserAvatar } from "./UserAvatar";
import { type EditTarget, type ReplyTarget } from "./MessageInput";

const REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🔥"];

export interface MessageReactionItem {
  id: string;
  messageId: string;
  userId: string;
  emoji: string;
  user: { id: string; displayName: string };
}

export interface AttachmentMeta {
  objectKey: string;
  fileKey: string;
  fileIv: string;
  fileName: string;
  mimeType: string;
  size: number;
}

export interface RawMessage {
  id: string;
  chatId: string;
  senderId: string;
  ciphertext: string;
  iv: string;
  isEdited?: boolean;
  isDeleted?: boolean;
  createdAt: string;
  status?: "sending" | "sent";
  sender: { id: string; displayName: string; avatarUrl?: string | null };
  reactions?: MessageReactionItem[];
}

export interface ForwardData {
  text: string;
  attachment?: AttachmentMeta;
  originalAuthorName: string;
}

interface MessageBubbleProps {
  message: RawMessage;
  currentUserId: string;
  isOwn: boolean;
  canDelete?: boolean;
  chatAesKey: CryptoKey;
  cryptoService: ChatCryptoService;
  apiClient: ChatApiClient;
  isRead?: boolean;
  onReply: (target: ReplyTarget) => void;
  onEdit: (target: EditTarget) => void;
  onDelete: (messageId: string) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onForward: (data: ForwardData) => void;
  onPreviewImage?: (src: string, title?: string) => void;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  currentUserId,
  isOwn,
  canDelete = isOwn,
  chatAesKey,
  cryptoService,
  apiClient,
  isRead,
  onReply,
  onEdit,
  onDelete,
  onToggleReaction,
  onForward,
  onPreviewImage,
}) => {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [attachment, setAttachment] = useState<AttachmentMeta | null>(null);
  const [replyTo, setReplyTo] = useState<ReplyTarget | null>(null);
  const [forwardedFrom, setForwardedFrom] = useState<{
    senderName: string;
  } | null>(null);
  const [decryptedImageUrl, setDecryptedImageUrl] = useState<string | null>(
    null,
  );
  const [decryptError, setDecryptError] = useState(false);
  const [showReactionPicker, setShowReactionPicker] = useState(false);

  useEffect(() => {
    if (message.isDeleted) {
      setText("");
      setAttachment(null);
      setDecryptedImageUrl(null);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;

    async function decrypt() {
      try {
        const plainJson = await cryptoService.decryptMessage(
          message.ciphertext,
          message.iv,
          chatAesKey,
        );
        const parsed = JSON.parse(plainJson);
        if (cancelled) return;

        setText(parsed.text || "");
        setReplyTo(parsed.replyTo || null);
        setForwardedFrom(parsed.forwardedFrom || null);
        setDecryptError(false);

        if (parsed.attachment) {
          const meta: AttachmentMeta = parsed.attachment;
          setAttachment(meta);

          if (meta.mimeType.startsWith("image/")) {
            const { downloadUrl } = await apiClient.request<{
              downloadUrl: string;
            }>(
              `/api/files/download-url?key=${encodeURIComponent(meta.objectKey)}`,
            );
            const res = await fetch(downloadUrl);
            const blob = await cryptoService.decryptFile(
              await res.arrayBuffer(),
              meta.fileKey,
              meta.fileIv,
              meta.mimeType,
            );
            if (!cancelled) {
              objectUrl = URL.createObjectURL(blob);
              setDecryptedImageUrl(objectUrl);
            }
          }
        } else {
          setAttachment(null);
        }
      } catch {
        if (!cancelled) setDecryptError(true);
      }
    }

    decrypt();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [message, chatAesKey, cryptoService, apiClient]);
  const handleDownloadFile = async () => {
    if (!attachment) return;
    try {
      const { downloadUrl } = await apiClient.request<{ downloadUrl: string }>(
        `/api/files/download-url?key=${encodeURIComponent(attachment.objectKey)}`,
      );
      const res = await fetch(downloadUrl);
      const blob = await cryptoService.decryptFile(
        await res.arrayBuffer(),
        attachment.fileKey,
        attachment.fileIv,
        attachment.mimeType,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = attachment.fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      alert(t("common.error"));
    }
  };

  // Группируем реакции по emoji
  const groupedReactions = React.useMemo(() => {
    const map = new Map<
      string,
      { emoji: string; count: number; hasMine: boolean; users: string[] }
    >();
    for (const r of message.reactions || []) {
      const entry = map.get(r.emoji) || {
        emoji: r.emoji,
        count: 0,
        hasMine: false,
        users: [],
      };
      entry.count += 1;
      if (r.userId === currentUserId) entry.hasMine = true;
      entry.users.push(r.user.displayName);
      map.set(r.emoji, entry);
    }
    return Array.from(map.values());
  }, [message.reactions, currentUserId]);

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
                {forwardedFrom && (
                  <div className="ec-msg-forwarded">
                    <Forward size={12} />
                    <span>
                      {t("messages.forwardedFrom", "Переслано от")}{" "}
                      <strong>{forwardedFrom.senderName}</strong>
                    </span>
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
                    style={{ cursor: "zoom-in" }}
                    src={decryptedImageUrl}
                    alt={attachment?.fileName}
                    className="ec-msg-image"
                    onClick={() =>
                      onPreviewImage?.(decryptedImageUrl, attachment?.fileName)
                    }
                  />
                )}

                {attachment && !attachment.mimeType.startsWith("image/") && (
                  <button
                    type="button"
                    onClick={handleDownloadFile}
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

          {/* Панель действий над сообщением при наведении */}
          {!message.isDeleted && !decryptError && (
            <div className="ec-msg-actions">
              <button
                type="button"
                className="ec-msg-action-btn"
                title={t("messages.react", "Реакция")}
                onClick={() => setShowReactionPicker((v) => !v)}
              >
                <SmilePlus size={14} />
              </button>
              <button
                type="button"
                className="ec-msg-action-btn"
                title={t("messages.reply", "Ответить")}
                onClick={() =>
                  onReply({
                    id: message.id,
                    senderName: message.sender.displayName,
                    textSnippet:
                      text.slice(0, 80) || attachment?.fileName || "Вложение",
                  })
                }
              >
                <Reply size={14} />
              </button>
              <button
                type="button"
                className="ec-msg-action-btn"
                title={t("messages.forward", "Переслать")}
                onClick={() =>
                  onForward({
                    text,
                    attachment: attachment || undefined,
                    originalAuthorName:
                      forwardedFrom?.senderName || message.sender.displayName,
                  })
                }
              >
                <Forward size={14} />
              </button>
              {isOwn && (text || attachment) && (
                <button
                  type="button"
                  className="ec-msg-action-btn"
                  title={t("messages.edit", "Редактировать")}
                  onClick={() =>
                    onEdit({
                      id: message.id,
                      currentText: text,
                      attachment: attachment || undefined,
                      replyTo,
                      forwardedFrom,
                    })
                  }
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
                      onDelete(message.id);
                    }
                  }}
                >
                  <Trash2 size={14} />
                </button>
              )}

              {showReactionPicker && (
                <div className="ec-reaction-picker">
                  {REACTION_EMOJIS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      className="ec-emoji-btn"
                      onClick={() => {
                        onToggleReaction(message.id, emoji);
                        setShowReactionPicker(false);
                      }}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Отображение поставленных реакций под пузырём */}
        {groupedReactions.length > 0 && !message.isDeleted && (
          <div className="ec-reactions-list">
            {groupedReactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                title={r.users.join(", ")}
                className={`ec-reaction-chip ${r.hasMine ? "mine" : ""}`}
                onClick={() => onToggleReaction(message.id, r.emoji)}
              >
                <span>{r.emoji}</span>
                <span>{r.count}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
