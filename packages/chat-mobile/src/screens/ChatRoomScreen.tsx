import React, { useRef, useState } from "react";
import {
  FlatList,
  SafeAreaView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { ChatCryptoService } from "@chat/core";
import { type MobileChatItem } from "./ChatListScreen";
import {
  MobileMessageBubble,
  type MobileMessage,
} from "../components/MobileMessageBubble";
import { MobileMessageInput } from "../components/MobileMessageInput";
import { chatRoomStyles as styles } from "../styles/chatRoom.styles";

interface ChatRoomScreenProps {
  chat: MobileChatItem;
  currentUserId: string;
  chatAesKey: CryptoKey;
  messages: MobileMessage[];
  typingUser: string | null;
  cryptoService: ChatCryptoService;
  apiBaseUrl: string;
  getToken: () => Promise<string | null>;
  onBack: () => void;
  onSendEncrypted: (payload: { ciphertext: string; iv: string }) => void;
  onTyping: (isTyping: boolean) => void;
}

export const ChatRoomScreen: React.FC<ChatRoomScreenProps> = ({
  chat,
  currentUserId,
  chatAesKey,
  messages,
  typingUser,
  cryptoService,
  apiBaseUrl,
  getToken,
  onBack,
  onSendEncrypted,
  onTyping,
}) => {
  const { t } = useTranslation();
  const [sending, setSending] = useState(false);
  const listRef = useRef<FlatList>(null);

  const myMember = chat.members.find((m) => m.userId === currentUserId);
  const peer =
    chat.type === "PRIVATE"
      ? chat.members.find((m) => m.userId !== currentUserId)?.user
      : null;
  const title =
    chat.type === "GROUP" ? chat.title || "Group" : peer?.displayName || "User";

  const handleSendText = async (text: string) => {
    setSending(true);
    onTyping(false);
    try {
      const payload = JSON.stringify({ text, attachment: null });
      onSendEncrypted(await cryptoService.encryptMessage(payload, chatAesKey));
    } finally {
      setSending(false);
    }
  };

  const handleSendFile = async (
    uri: string,
    fileName: string,
    mimeType: string,
    caption: string,
  ) => {
    setSending(true);
    try {
      const fileRes = await fetch(uri);
      const arrayBuf = await fileRes.arrayBuffer();
      const { encryptedBlob, fileKeyBase64, fileIvBase64 } =
        await cryptoService.encryptFile(arrayBuf);

      const token = await getToken();
      const urlRes = await fetch(`${apiBaseUrl}/api/files/upload-url`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contentType: "application/octet-stream",
          sizeBytes: arrayBuf.byteLength,
        }),
      });
      const { uploadUrl, objectKey } = await urlRes.json();

      await fetch(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: encryptedBlob,
      });

      const payload = JSON.stringify({
        text: caption,
        attachment: {
          objectKey,
          fileKey: fileKeyBase64,
          fileIv: fileIvBase64,
          fileName,
          mimeType,
          size: arrayBuf.byteLength,
        },
      });
      onSendEncrypted(await cryptoService.encryptMessage(payload, chatAesKey));
    } finally {
      setSending(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}>
          <Text style={styles.backText}>←</Text>
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {title}
          </Text>
          {typingUser ? (
            <Text style={styles.typingText}>
              {typingUser} {t("common.typing")}
            </Text>
          ) : (
            <Text style={styles.e2eText}>🔒 E2EE</Text>
          )}
        </View>
      </View>

      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.messagesList}
        onContentSizeChange={() =>
          listRef.current?.scrollToEnd({ animated: true })
        }
        renderItem={({ item }) => {
          const msgTime = new Date(item.createdAt).getTime();
          const isRead = chat.members.some(
            (m) =>
              m.userId !== currentUserId &&
              m.lastReadAt &&
              new Date(m.lastReadAt).getTime() >= msgTime,
          );
          return (
            <MobileMessageBubble
              message={item}
              isOwn={item.senderId === currentUserId}
              isRead={isRead}
              chatAesKey={chatAesKey}
              cryptoService={cryptoService}
            />
          );
        }}
      />

      <MobileMessageInput
        isReadOnly={myMember?.role === "READONLY"}
        sending={sending}
        onSendText={handleSendText}
        onSendFile={handleSendFile}
        onTyping={onTyping}
      />
    </SafeAreaView>
  );
};
