import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pin, X } from "lucide-react";
import { ChatCryptoService } from "@chat/core";
import { type RawMessage } from "../message/message.types";

interface PinnedMessageBannerProps {
  pinnedMessage: RawMessage | null | undefined;
  chatAesKey: CryptoKey;
  cryptoService: ChatCryptoService;
  canUnpin: boolean;
  onJumpToMessage: (messageId: string) => void;
  onUnpin: () => void;
}

export const PinnedMessageBanner: React.FC<PinnedMessageBannerProps> = ({
  pinnedMessage,
  chatAesKey,
  cryptoService,
  canUnpin,
  onJumpToMessage,
  onUnpin,
}) => {
  const { t } = useTranslation();
  const [previewText, setPreviewText] = useState("");

  useEffect(() => {
    if (!pinnedMessage || pinnedMessage.isDeleted) {
      setPreviewText("");
      return;
    }

    let cancelled = false;
    cryptoService
      .decryptMessage(pinnedMessage.ciphertext, pinnedMessage.iv, chatAesKey)
      .then((plainJson) => {
        if (cancelled) return;
        const parsed = JSON.parse(plainJson);
        const snippet =
          parsed.text ||
          parsed.forwardedMessage?.text ||
          parsed.attachment?.fileName ||
          t("files.attachFile", "Вложение");
        setPreviewText(snippet);
      })
      .catch(() => {
        if (!cancelled) setPreviewText("🔒 Encrypted message");
      });

    return () => {
      cancelled = true;
    };
  }, [pinnedMessage, chatAesKey, cryptoService, t]);

  if (!pinnedMessage || pinnedMessage.isDeleted) return null;

  return (
    <div
      className="ec-pinned-banner"
      onClick={() => onJumpToMessage(pinnedMessage.id)}
    >
      <Pin size={15} color="#2563eb" style={{ flexShrink: 0 }} />
      <div className="ec-pinned-banner-body">
        <div className="ec-pinned-banner-title">
          {t("messages.pinnedMessage", "Закреплённое сообщение")} ·{" "}
          <span>{pinnedMessage.sender?.displayName}</span>
        </div>
        <div className="ec-pinned-banner-text">{previewText}</div>
      </div>
      {canUnpin && (
        <button
          type="button"
          className="ec-btn-icon"
          title={t("messages.unpinMessage", "Открепить сообщение")}
          onClick={(e) => {
            e.stopPropagation();
            onUnpin();
          }}
        >
          <X size={16} />
        </button>
      )}
    </div>
  );
};
