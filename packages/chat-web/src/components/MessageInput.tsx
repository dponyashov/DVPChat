import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Paperclip, Send, Smile, X } from "lucide-react";
import { ChatCryptoService } from "@chat/core";
import { ChatApiClient } from "../services/api.client";
import { type ForwardedPayload } from "./message/message.types";
import { type EditTarget, type ReplyTarget } from "./input/input.types";
import { InputContextBanner } from "./input/InputContextBanner";
import { EmojiPickerPopover } from "./input/EmojiPickerPopover";

export * from "./input/input.types";

interface MessageInputProps {
  chatId: string;
  chatAesKey: CryptoKey;
  isReadOnly?: boolean;
  cryptoService: ChatCryptoService;
  apiClient: ChatApiClient;
  replyTo: ReplyTarget | null;
  onCancelReply: () => void;
  forwardTarget: ForwardedPayload | null;
  onCancelForward: () => void;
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
  forwardTarget,
  onCancelForward,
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
  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [stagedPreviewUrl, setStagedPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [showEmojis, setShowEmojis] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    if (!stagedFile || !stagedFile.type.startsWith("image/")) {
      setStagedPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(stagedFile);
    setStagedPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [stagedFile]);

  useEffect(() => {
    setStagedFile(null);
  }, [chatId]);

  useEffect(() => {
    if (editTarget) {
      setText(editTarget.currentText);
      setStagedFile(null);
      textareaRef.current?.focus();
    } else {
      setText(localStorage.getItem(`ec_draft_${chatId}`) || "");
      if (forwardTarget) textareaRef.current?.focus();
    }
  }, [chatId, editTarget, forwardTarget]);

  const handleTextChange = (value: string) => {
    setText(value);
    if (!editTarget) {
      if (value) localStorage.setItem(`ec_draft_${chatId}`, value);
      else localStorage.removeItem(`ec_draft_${chatId}`);
    }

    onTyping(value.trim().length > 0);
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => onTyping(false), 2000);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = text.trim();
    const canSubmitEmpty = Boolean(
      stagedFile ||
      forwardTarget ||
      (editTarget && (editTarget.forwardedMessage || editTarget.attachment)),
    );
    if ((!trimmed && !canSubmitEmpty) || isReadOnly || uploading) return;

    if (editTarget) {
      const payloadJson = JSON.stringify({
        text: trimmed,
        ...(editTarget.attachment ? { attachment: editTarget.attachment } : {}),
        ...(editTarget.replyTo ? { replyTo: editTarget.replyTo } : {}),
        ...(editTarget.forwardedMessage
          ? { forwardedMessage: editTarget.forwardedMessage }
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

    setUploading(true);
    try {
      let attachmentMeta: any = undefined;
      if (stagedFile) {
        const { encryptedBlob, fileKeyBase64, fileIvBase64 } =
          await cryptoService.encryptFile(stagedFile);
        const objectKey = await apiClient.uploadEncryptedBlob(encryptedBlob);
        attachmentMeta = {
          objectKey,
          fileName: stagedFile.name || `image-${Date.now()}.png`,
          mimeType: stagedFile.type || "application/octet-stream",
          size: stagedFile.size,
          fileKey: fileKeyBase64,
          fileIv: fileIvBase64,
        };
      }

      const payloadJson = JSON.stringify({
        text: trimmed,
        ...(replyTo ? { replyTo } : {}),
        ...(forwardTarget ? { forwardedMessage: forwardTarget } : {}),
        ...(attachmentMeta ? { attachment: attachmentMeta } : {}),
      });

      const { ciphertext, iv } = await cryptoService.encryptMessage(
        payloadJson,
        chatAesKey,
      );

      setText("");
      setStagedFile(null);
      localStorage.removeItem(`ec_draft_${chatId}`);
      onCancelReply();
      onCancelForward();
      setShowEmojis(false);
      onTyping(false);

      onSendEncrypted({ ciphertext, iv });
    } finally {
      setUploading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    } else if (e.key === "Escape") {
      if (editTarget) onCancelEdit();
      if (replyTo) onCancelReply();
      if (forwardTarget) onCancelForward();
      if (stagedFile) setStagedFile(null);
      setShowEmojis(false);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (editTarget) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.kind === "file") {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          setStagedFile(file);
          textareaRef.current?.focus();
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

  const isSubmitDisabled =
    (!text.trim() &&
      !stagedFile &&
      !forwardTarget &&
      !(
        editTarget &&
        (editTarget.forwardedMessage || editTarget.attachment)
      )) ||
    uploading;

  return (
    <div className="ec-input-area">
      <InputContextBanner
        replyTo={replyTo}
        forwardTarget={forwardTarget}
        editTarget={editTarget}
        onCancelReply={onCancelReply}
        onCancelForward={onCancelForward}
        onCancelEdit={onCancelEdit}
      />

      {stagedFile && (
        <div className="ec-attachment-preview">
          {stagedPreviewUrl && (
            <img
              src={stagedPreviewUrl}
              alt={stagedFile.name}
              className="ec-attachment-thumb"
            />
          )}
          <div style={{ flex: 1, minWidth: 0, fontSize: 13 }}>
            <div className="ec-truncate">
              <strong>
                {stagedFile.name ||
                  t("files.clipboardImage", "Изображение из буфера")}
              </strong>
            </div>
            <div style={{ color: "#6b7280", fontSize: 11 }}>
              {(stagedFile.size / 1024).toFixed(1)} KB
            </div>
          </div>
          <button
            type="button"
            className="ec-btn-icon"
            disabled={uploading}
            onClick={() => setStagedFile(null)}
          >
            <X size={16} />
          </button>
        </div>
      )}

      <EmojiPickerPopover
        visible={showEmojis}
        onSelect={(emoji) => {
          handleTextChange(text + emoji);
          textareaRef.current?.focus();
        }}
      />

      <form className="ec-row" onSubmit={handleSubmit}>
        <input
          ref={fileInputRef}
          type="file"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              setStagedFile(file);
              e.target.value = "";
              textareaRef.current?.focus();
            }
          }}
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
          disabled={isSubmitDisabled}
          title={editTarget ? t("common.save") : t("chats.send")}
        >
          {editTarget ? <Check size={18} /> : <Send size={18} />}
        </button>
      </form>
    </div>
  );
};
