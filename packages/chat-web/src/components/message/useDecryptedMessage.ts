import { useEffect, useState } from "react";
import { ChatCryptoService } from "@chat/core";
import { ChatApiClient } from "../../services/api.client";
import { type ReplyTarget } from "../MessageInput";
import {
  type AttachmentMeta,
  type ForwardedPayload,
  type RawMessage,
} from "./message.types";

export function useDecryptedMessage(
  message: RawMessage,
  chatAesKey: CryptoKey,
  cryptoService: ChatCryptoService,
  apiClient: ChatApiClient,
) {
  const [text, setText] = useState("");
  const [attachment, setAttachment] = useState<AttachmentMeta | null>(null);
  const [replyTo, setReplyTo] = useState<ReplyTarget | null>(null);
  const [forwardedMessage, setForwardedMessage] =
    useState<ForwardedPayload | null>(null);
  const [decryptedImageUrl, setDecryptedImageUrl] = useState<string | null>(
    null,
  );
  const [forwardedImageUrl, setForwardedImageUrl] = useState<string | null>(
    null,
  );
  const [decryptError, setDecryptError] = useState(false);

  useEffect(() => {
    if (message.isDeleted) {
      setText("");
      setAttachment(null);
      setReplyTo(null);
      setForwardedMessage(null);
      setDecryptedImageUrl(null);
      setForwardedImageUrl(null);
      return;
    }

    let cancelled = false;
    let mainObjectUrl: string | null = null;
    let fwdObjectUrl: string | null = null;

    async function loadDecryptedImage(meta: AttachmentMeta): Promise<string> {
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
      return URL.createObjectURL(blob);
    }

    async function decrypt() {
      try {
        const plainJson = await cryptoService.decryptMessage(
          message.ciphertext,
          message.iv,
          chatAesKey,
        );
        const parsed = JSON.parse(plainJson);
        if (cancelled) return;

        setDecryptError(false);
        setReplyTo(parsed.replyTo || null);

        let fwd: ForwardedPayload | null = null;
        if (parsed.forwardedMessage) {
          fwd = parsed.forwardedMessage;
          setText(parsed.text || "");
          setAttachment(parsed.attachment || null);
        } else if (parsed.forwardedFrom) {
          fwd = {
            senderName: parsed.forwardedFrom.senderName,
            text: parsed.text || "",
            attachment: parsed.attachment || undefined,
          };
          setText("");
          setAttachment(null);
        } else {
          setText(parsed.text || "");
          setAttachment(parsed.attachment || null);
        }
        setForwardedMessage(fwd);

        const mainAtt: AttachmentMeta | null = parsed.forwardedFrom
          ? null
          : parsed.attachment || null;

        if (mainAtt && mainAtt.mimeType.startsWith("image/")) {
          const url = await loadDecryptedImage(mainAtt);
          if (!cancelled) {
            mainObjectUrl = url;
            setDecryptedImageUrl(url);
          } else {
            URL.revokeObjectURL(url);
          }
        } else {
          setDecryptedImageUrl(null);
        }

        if (fwd?.attachment && fwd.attachment.mimeType.startsWith("image/")) {
          const url = await loadDecryptedImage(fwd.attachment);
          if (!cancelled) {
            fwdObjectUrl = url;
            setForwardedImageUrl(url);
          } else {
            URL.revokeObjectURL(url);
          }
        } else {
          setForwardedImageUrl(null);
        }
      } catch {
        if (!cancelled) setDecryptError(true);
      }
    }

    decrypt();
    return () => {
      cancelled = true;
      if (mainObjectUrl) URL.revokeObjectURL(mainObjectUrl);
      if (fwdObjectUrl) URL.revokeObjectURL(fwdObjectUrl);
    };
  }, [message, chatAesKey, cryptoService, apiClient]);

  return {
    text,
    attachment,
    replyTo,
    forwardedMessage,
    decryptedImageUrl,
    forwardedImageUrl,
    decryptError,
  };
}
