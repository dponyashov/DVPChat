import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { ChatCryptoService } from "@chat/core";
import { chatRoomStyles as styles } from "../styles/chatRoom.styles";

export interface MobileMessage {
  id: string;
  chatId: string;
  senderId: string;
  ciphertext: string;
  iv: string;
  createdAt: string;
  status?: "sending" | "sent";
  sender: { id: string; displayName: string };
}

interface MobileMessageBubbleProps {
  message: MobileMessage;
  isOwn: boolean;
  isRead: boolean;
  chatAesKey: CryptoKey;
  cryptoService: ChatCryptoService;
}

export const MobileMessageBubble: React.FC<MobileMessageBubbleProps> = ({
  message,
  isOwn,
  isRead,
  chatAesKey,
  cryptoService,
}) => {
  const [content, setContent] = useState<{
    text: string;
    fileName?: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    cryptoService
      .decryptMessage(message.ciphertext, message.iv, chatAesKey)
      .then((plain) => {
        if (cancelled) return;
        const parsed = JSON.parse(plain);
        setContent({
          text: parsed.text || "",
          fileName: parsed.attachment?.fileName,
        });
      })
      .catch(() => {
        if (!cancelled) setContent({ text: "🔒 Encrypted message" });
      });

    return () => {
      cancelled = true;
    };
  }, [message, chatAesKey, cryptoService]);

  return (
    <View style={[styles.msgRow, isOwn ? styles.msgRowOwn : styles.msgRowPeer]}>
      {!isOwn && (
        <Text style={styles.senderName}>{message.sender.displayName}</Text>
      )}
      <View
        style={[styles.bubble, isOwn ? styles.bubbleOwn : styles.bubblePeer]}
      >
        {content?.fileName && (
          <Text style={[styles.fileLabel, isOwn && styles.textOwn]}>
            📎 {content.fileName}
          </Text>
        )}
        {content?.text ? (
          <Text style={[styles.msgText, isOwn && styles.textOwn]}>
            {content.text}
          </Text>
        ) : null}

        <View style={styles.metaRow}>
          <Text style={[styles.timeText, isOwn && styles.timeOwn]}>
            {new Date(message.createdAt).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </Text>
          {isOwn && (
            <Text style={styles.statusIcon}>
              {message.status === "sending" ? " 🕒" : isRead ? " ✓✓" : " ✓"}
            </Text>
          )}
        </View>
      </View>
    </View>
  );
};
