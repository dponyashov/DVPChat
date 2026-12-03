import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, FileText } from "lucide-react";
import { ChatCryptoService } from "@chat/core";
import { ChatApiClient } from "../services/api.client";

export interface RawMessage {
  id: string;
  chatId: string;
  senderId: string;
  ciphertext: string;
  iv: string;
  createdAt: string;
  sender: { id: string; displayName: string; avatarUrl?: string };
}

interface AttachmentMeta {
  objectKey: string;
  fileKey: string;
  fileIv: string;
  fileName: string;
  mimeType: string;
  size: number;
}

interface MessageBubbleProps {
  message: RawMessage;
  isOwn: boolean;
  chatAesKey: CryptoKey;
  cryptoService: ChatCryptoService;
  apiClient: ChatApiClient;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  isOwn,
  chatAesKey,
  cryptoService,
  apiClient,
}) => {
  const { t } = useTranslation();
  const [text, setText] = useState<string>("");
  const [attachment, setAttachment] = useState<AttachmentMeta | null>(null);
  const [decryptedImageUrl, setDecryptedImageUrl] = useState<string | null>(
    null,
  );
  const [decryptError, setDecryptError] = useState(false);

  useEffect(() => {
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
        if (parsed.attachment) {
          const meta: AttachmentMeta = parsed.attachment;
          setAttachment(meta);

          // Если вложение — картинка или скриншот, сразу скачиваем и расшифровываем для превью
          if (meta.mimeType.startsWith("image/")) {
            const { downloadUrl } = await apiClient.request<{
              downloadUrl: string;
            }>(
              `/api/files/download-url?key=${encodeURIComponent(meta.objectKey)}`,
            );
            const res = await fetch(downloadUrl);
            const encBuf = await res.arrayBuffer();
            const blob = await cryptoService.decryptFile(
              encBuf,
              meta.fileKey,
              meta.fileIv,
              meta.mimeType,
            );
            if (!cancelled) {
              objectUrl = URL.createObjectURL(blob);
              setDecryptedImageUrl(objectUrl);
            }
          }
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
      const encBuf = await res.arrayBuffer();
      const blob = await cryptoService.decryptFile(
        encBuf,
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

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: isOwn ? "flex-end" : "flex-start",
        marginBottom: "12px",
      }}
    >
      {!isOwn && (
        <span
          style={{ fontSize: "12px", color: "#6b7280", marginBottom: "4px" }}
        >
          {message.sender.displayName}
        </span>
      )}

      <div
        style={{
          maxWidth: "70%",
          padding: "10px 14px",
          borderRadius: "12px",
          background: isOwn ? "#2563eb" : "#f3f4f6",
          color: isOwn ? "#ffffff" : "#111827",
        }}
      >
        {decryptError ? (
          <span style={{ fontStyle: "italic", opacity: 0.8 }}>
            🔒 Encrypted message
          </span>
        ) : (
          <>
            {decryptedImageUrl && (
              <img
                src={decryptedImageUrl}
                alt={attachment?.fileName}
                style={{
                  maxWidth: "100%",
                  maxHeight: "280px",
                  borderRadius: "8px",
                  marginBottom: text ? "8px" : 0,
                  display: "block",
                }}
              />
            )}

            {attachment && !attachment.mimeType.startsWith("image/") && (
              <button
                type="button"
                onClick={handleDownloadFile}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "8px 12px",
                  background: isOwn ? "rgba(255,255,255,0.15)" : "#e5e7eb",
                  color: "inherit",
                  border: "none",
                  borderRadius: "8px",
                  cursor: "pointer",
                  marginBottom: text ? "8px" : 0,
                }}
              >
                <FileText size={18} />
                <span style={{ fontSize: "13px" }}>{attachment.fileName}</span>
                <Download size={16} />
              </button>
            )}

            {text && (
              <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                {text}
              </div>
            )}
          </>
        )}

        <div
          style={{
            fontSize: "10px",
            opacity: 0.7,
            textAlign: "right",
            marginTop: "4px",
          }}
        >
          {new Date(message.createdAt).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </div>
      </div>
    </div>
  );
};
