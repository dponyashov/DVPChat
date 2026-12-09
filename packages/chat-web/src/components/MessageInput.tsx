import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Paperclip, Send, Smile, X, Check } from "lucide-react";
import { ChatCryptoService } from "@chat/core";
import { ChatApiClient } from "../services/api.client";

const QUICK_EMOJIS = [
  "😀",
  "😂",
  "🥰",
  "😎",
  "🤔",
  "👍",
  "👎",
  "❤️",
  "🔥",
  "🎉",
  "👏",
  "🙏",
  "😢",
  "😮",
  "😡",
  "✅",
];

export interface ReplyTarget {
  id: string;
  senderName: string;
  textSnippet: string;
}

export interface EditTarget {
  id: string;
  currentText: string;
  attachment?: any;
  replyTo?: ReplyTarget | null;
  forwardedFrom?: { senderName: string } | null;
}

interface MessageInputProps {
  chatId: string;
  chatAesKey: CryptoKey;
  isReadOnly?: boolean;
  cryptoService: ChatCryptoService;
  apiClient: ChatApiClient;
  replyTo: ReplyTarget | null;
  onCancelReply: () => void;
  editTarget: EditTarget | null;
  onCancelEdit: () => void;
  onSendEncrypted: (payload: { ciphertext: string; iv: string }) => void;
  onEditEncrypted: (
    messageId: string,
    payload: { ciphertext: string; iv: string },
  ) => void;
  onTyping: (isTyping: boolean) => void;
}

export const MessageInput: React.FC<MessageInputProps> = ({
  chatId,
  chatAesKey,
  isReadOnly = false,
  cryptoService,
  apiClient,
  replyTo,
  onCancelReply,
  editTarget,
  onCancelEdit,
  onSendEncrypted,
  onEditEncrypted,
  onTyping,
}) => {
  const { t } = useTranslation();
  const [text, setText] = useState<string>(
    () => localStorage.getItem(`ec_draft_${chatId}`) || "",
  );
  const [uploading, setUploading] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    if (editTarget) {
      setText(editTarget.currentText);
      textareaRef.current?.focus();
    } else {
      setText(localStorage.getItem(`ec_draft_${chatId}`) || "");
    }
  }, [chatId, editTarget]);

  const handleTextChange = (value: string) => {
    setText(value);
    if (!editTarget) {
      if (value) {
        localStorage.setItem(`ec_draft_${chatId}`, value);
      } else {
        localStorage.removeItem(`ec_draft_${chatId}`);
      }
    }

    onTyping(value.trim().length > 0);
    if (typingTimeoutRef.current) {
      window.clearTimeout(typingTimeoutRef.current);
    }
    typingTimeoutRef.current = window.setTimeout(() => {
      onTyping(false);
    }, 2000);
  };

  const handleInsertEmoji = (emoji: string) => {
    handleTextChange(text + emoji);
    textareaRef.current?.focus();
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || isReadOnly) return;

    if (editTarget) {
      const payloadJson = JSON.stringify({
        text: trimmed,
        ...(editTarget.attachment ? { attachment: editTarget.attachment } : {}),
        ...(editTarget.replyTo ? { replyTo: editTarget.replyTo } : {}),
        ...(editTarget.forwardedFrom
          ? { forwardedFrom: editTarget.forwardedFrom }
          : {}),
      });
      const { ciphertext, iv } = await cryptoService.encryptMessage(
        payloadJson,
        chatAesKey,
      );
      onEditEncrypted(editTarget.id, { ciphertext, iv });
      onCancelEdit();
      setText(localStorage.getItem(`ec_draft_${chatId}`) || "");
      setShowEmojis(false);
      return;
    }

    const payloadJson = JSON.stringify({
      text: trimmed,
      ...(replyTo ? { replyTo } : {}),
    });
    const { ciphertext, iv } = await cryptoService.encryptMessage(
      payloadJson,
      chatAesKey,
    );

    setText("");
    localStorage.removeItem(`ec_draft_${chatId}`);
    onCancelReply();
    setShowEmojis(false);
    onTyping(false);

    onSendEncrypted({ ciphertext, iv });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    } else if (e.key === "Escape") {
      if (editTarget) onCancelEdit();
      if (replyTo) onCancelReply();
      setShowEmojis(false);
    }
  };

  const uploadAndSendFile = async (file: File) => {
    if (isReadOnly) return;
    setUploading(true);
    try {
      const { encryptedBlob, fileKeyBase64, fileIvBase64 } =
        await cryptoService.encryptFile(file);
      const objectKey = await apiClient.uploadEncryptedBlob(encryptedBlob);

      const payloadJson = JSON.stringify({
        text: text.trim(),
        ...(replyTo ? { replyTo } : {}),
        attachment: {
          objectKey,
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          size: file.size,
          fileKey: fileKeyBase64,
          fileIv: fileIvBase64,
        },
      });

      const { ciphertext, iv } = await cryptoService.encryptMessage(
        payloadJson,
        chatAesKey,
      );

      setText("");
      localStorage.removeItem(`ec_draft_${chatId}`);
      onCancelReply();
      onSendEncrypted({ ciphertext, iv });
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await uploadAndSendFile(file);
      e.target.value = "";
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.kind === "file") {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          await uploadAndSendFile(file);
          return;
        }
      }
    }
  };

  if (isReadOnly) {
    return (
      <div className="ec-readonly-banner">{t("chats.readOnlyNotice")}</div>
    );
  }

  return (
    <div className="ec-input-area">
      {(replyTo || editTarget) && (
        <div className="ec-reply-banner">
          <div className="ec-reply-banner-content">
            <strong>
              {editTarget
                ? t("messages.editing", "Редактирование")
                : `${t("messages.replyTo", "Ответ для")} ${replyTo?.senderName}`}
            </strong>
            <div className="ec-reply-banner-text">
              {editTarget ? editTarget.currentText : replyTo?.textSnippet}
            </div>
          </div>
          <button
            type="button"
            className="ec-btn-icon"
            onClick={editTarget ? onCancelEdit : onCancelReply}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {showEmojis && (
        <div className="ec-emoji-popover">
          {QUICK_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className="ec-emoji-btn"
              onClick={() => handleInsertEmoji(emoji)}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      <form className="ec-row" onSubmit={handleSubmit}>
        <input
          ref={fileInputRef}
          type="file"
          hidden
          onChange={handleFileChange}
        />

        {!editTarget && (
          <button
            type="button"
            className="ec-btn-icon"
            disabled={uploading}
            title={t("files.attachFile")}
            onClick={() => fileInputRef.current?.click()}
          >
            <Paperclip size={18} />
          </button>
        )}

        <button
          type="button"
          className="ec-btn-icon"
          title={t("messages.emoji", "Смайлы")}
          onClick={() => setShowEmojis((prev) => !prev)}
        >
          <Smile size={18} />
        </button>

        <textarea
          ref={textareaRef}
          rows={1}
          className="ec-textarea"
          disabled={uploading}
          placeholder={
            uploading ? t("files.uploading") : t("chats.messagePlaceholder")
          }
          value={text}
          onChange={(e) => handleTextChange(e.target.value)}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
        />

        <button
          type="submit"
          className="ec-btn-primary"
          disabled={!text.trim() || uploading}
          title={editTarget ? t("common.save") : t("chats.send")}
        >
          {editTarget ? <Check size={18} /> : <Send size={18} />}
        </button>
      </form>
    </div>
  );
};
