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
      <div
        style={{
          padding: "12px",
          textAlign: "center",
          color: "#888",
          background: "#f5f5f5",
        }}
      >
        {t("chats.readOnlyNotice")}
      </div>
    );
  }

  // Обработка выбора файла с диска или вставки скриншота
  const handleFileSelect = (file: File) => {
    setAttachedFile(file);
    if (file.type.startsWith("image/")) {
      setPreviewUrl(URL.createObjectURL(file));
    } else {
      setPreviewUrl(null);
    }
  };

  // Перехват скриншотов из буфера обмена (Ctrl+V)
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

      // 1. Если есть файл или скриншот — шифруем и загружаем в S3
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

      // 2. Формируем единый JSON-пакет сообщения и шифруем его ключом чата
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
    <div
      style={{
        borderTop: "1px solid #e5e7eb",
        padding: "12px",
        background: "#fff",
      }}
    >
      {/* Предпросмотр прикрепленного файла или скриншота */}
      {attachedFile && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "10px",
            marginBottom: "8px",
            padding: "8px",
            background: "#f3f4f6",
            borderRadius: "8px",
          }}
        >
          {previewUrl && (
            <img
              src={previewUrl}
              alt="preview"
              style={{
                width: 48,
                height: 48,
                objectFit: "cover",
                borderRadius: 4,
              }}
            />
          )}
          <span style={{ fontSize: "13px", flex: 1 }}>{attachedFile.name}</span>
          <button
            type="button"
            onClick={clearAttachment}
            style={{ border: "none", background: "none", cursor: "pointer" }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        style={{ display: "flex", gap: "8px", alignItems: "center" }}
      >
        <input
          type="file"
          ref={fileInputRef}
          style={{ display: "none" }}
          onChange={(e) =>
            e.target.files?.[0] && handleFileSelect(e.target.files[0])
          }
        />

        <button
          type="button"
          title={t("files.attachFile")}
          onClick={() => fileInputRef.current?.click()}
          disabled={isSending}
          style={{
            padding: "8px",
            cursor: "pointer",
            background: "none",
            border: "1px solid #ddd",
            borderRadius: "8px",
          }}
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
          style={{
            flex: 1,
            padding: "10px",
            borderRadius: "8px",
            border: "1px solid #ddd",
            resize: "none",
            fontFamily: "inherit",
          }}
        />

        <button
          type="submit"
          disabled={isSending || (!text.trim() && !attachedFile)}
          style={{
            padding: "10px 16px",
            background: "#2563eb",
            color: "#fff",
            border: "none",
            borderRadius: "8px",
            cursor: "pointer",
            display: "flex",
            alignItems: "center",
            gap: "6px",
          }}
        >
          <Send size={16} />
          <span>{t("chats.send")}</span>
        </button>
      </form>
    </div>
  );
};
