import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, CheckCheck, Clock, Download, FileText } from "lucide-react";
import { ChatCryptoService } from "@chat/core";
import { ChatApiClient } from "../services/api.client";
import { UserAvatar } from "./UserAvatar";

export interface RawMessage {
  id: string;
  chatId: string;
  senderId: string;
  ciphertext: string;
  iv: string;
  createdAt: string;
  status?: "sending" | "sent";
  sender: { id: string; displayName: string; avatarUrl?: string | null };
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
  isRead?: boolean;
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  isOwn,
  chatAesKey,
  cryptoService,
  apiClient,
  isRead,
}) => {
  const { t } = useTranslation();
  const [text, setText] = useState("");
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

        <div className="ec-msg-bubble">
          {decryptError ? (
            <span>🔒 Encrypted message</span>
          ) : (
            <>
              {decryptedImageUrl && (
                <img
                  src={decryptedImageUrl}
                  alt={attachment?.fileName}
                  className="ec-msg-image"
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
          <div
            className="ec-msg-time"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: 4,
            }}
          >
            <span>
              {new Date(message.createdAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
            {isOwn && (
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
          {/* <div className="ec-msg-time">
            {new Date(message.createdAt).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </div> */}
        </div>
      </div>
    </div>
  );
};
