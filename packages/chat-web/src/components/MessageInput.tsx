import React, { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Paperclip, Send, X } from "lucide-react";
import { ChatCryptoService } from "@chat/core";
import { ChatApiClient } from "../services/api.client";

interface MessageInputProps {
  chatId: string;
  chatAesKey: CryptoKey;
  isReadOnly: boolean;
  cryptoService: ChatCryptoService;
  apiClient: ChatApiClient;
  onSendEncrypted: (payload: { ciphertext: string; iv: string }) => void;
  onTyping: (isTyping: boolean) => void;
}

export const MessageInput: React.FC<MessageInputProps> = ({
  chatAesKey,
  isReadOnly,
  cryptoService,
  apiClient,
  onSendEncrypted,
  onTyping,
}) => {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [attachedFile, setAttachedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (isReadOnly) {
    return (
      <div className="ec-readonly-banner">{t("chats.readOnlyNotice")}</div>
    );
  }

  const handleFileSelect = (file: File) => {
    setAttachedFile(file);
    if (file.type.startsWith("image/")) {
      setPreviewUrl(URL.createObjectURL(file));
    } else {
      setPreviewUrl(null);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    for (const item of items) {
      if (item.type.startsWith("image/")) {
        const blob = item.getAsFile();
        if (blob) {
          e.preventDefault();
          const screenshotFile = new File(
            [blob],
            `screenshot_${Date.now()}.png`,
            {
              type: blob.type,
            },
          );
          handleFileSelect(screenshotFile);
          break;
        }
      }
    }
  };

  const clearAttachment = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setAttachedFile(null);
    setPreviewUrl(null);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if ((!text.trim() && !attachedFile) || isSending) return;

    setIsSending(true);
    onTyping(false);

    try {
      let attachmentMeta = null;

      if (attachedFile) {
        const { encryptedBlob, fileKeyBase64, fileIvBase64 } =
          await cryptoService.encryptFile(attachedFile);

        const objectKey = await apiClient.uploadEncryptedBlob(encryptedBlob);

        attachmentMeta = {
          objectKey,
          fileKey: fileKeyBase64,
          fileIv: fileIvBase64,
          fileName: attachedFile.name,
          mimeType: attachedFile.type || "application/octet-stream",
          size: attachedFile.size,
        };
      }

      const messagePayload = JSON.stringify({
        text: text.trim(),
        attachment: attachmentMeta,
      });

      const encrypted = await cryptoService.encryptMessage(
        messagePayload,
        chatAesKey,
      );
      onSendEncrypted(encrypted);

      setText("");
      clearAttachment();
    } catch (err) {
      console.error("Failed to send message:", err);
      alert(t("common.error"));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="ec-input-area">
      {attachedFile && (
        <div className="ec-attachment-preview">
          {previewUrl && (
            <img
              src={previewUrl}
              alt="preview"
              className="ec-attachment-thumb"
            />
          )}
          <span className="ec-truncate" style={{ flex: 1, fontSize: 13 }}>
            {attachedFile.name}
          </span>
          <button
            type="button"
            onClick={clearAttachment}
            className="ec-btn-icon"
          >
            <X size={16} />
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="ec-row">
        <input
          type="file"
          ref={fileInputRef}
          hidden
          onChange={(e) =>
            e.target.files?.[0] && handleFileSelect(e.target.files[0])
          }
        />

        <button
          type="button"
          title={t("files.attachFile")}
          onClick={() => fileInputRef.current?.click()}
          disabled={isSending}
          className="ec-btn-icon"
        >
          <Paperclip size={18} />
        </button>

        <textarea
          rows={1}
          value={text}
          disabled={isSending}
          placeholder={
            isSending ? t("files.uploading") : t("chats.messagePlaceholder")
          }
          onPaste={handlePaste}
          onChange={(e) => {
            setText(e.target.value);
            onTyping(e.target.value.length > 0);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSubmit();
            }
          }}
          className="ec-textarea"
        />

        <button
          type="submit"
          disabled={isSending || (!text.trim() && !attachedFile)}
          className="ec-btn-primary"
        >
          <Send size={16} />
          <span>{t("chats.send")}</span>
        </button>
      </form>
    </div>
  );
};
