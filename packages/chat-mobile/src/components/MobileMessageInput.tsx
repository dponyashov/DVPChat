import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { chatRoomStyles as styles } from "../styles/chatRoom.styles";

interface MobileMessageInputProps {
  isReadOnly: boolean;
  sending: boolean;
  onSendText: (text: string) => Promise<void>;
  onSendFile: (
    uri: string,
    fileName: string,
    mimeType: string,
    caption: string,
  ) => Promise<void>;
  onTyping: (isTyping: boolean) => void;
}

export const MobileMessageInput: React.FC<MobileMessageInputProps> = ({
  isReadOnly,
  sending,
  onSendText,
  onSendFile,
  onTyping,
}) => {
  const { t } = useTranslation();
  const [text, setText] = useState("");

  if (isReadOnly) {
    return (
      <View style={styles.readOnlyBox}>
        <Text style={styles.readOnlyText}>{t("chats.readOnlyNotice")}</Text>
      </View>
    );
  }

  const handleTextSubmit = async () => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    await onSendText(trimmed);
    setText("");
  };

  const handlePickImage = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.85,
    });
    if (!res.canceled && res.assets[0]) {
      const asset = res.assets[0];
      await onSendFile(
        asset.uri,
        asset.fileName || `photo_${Date.now()}.jpg`,
        asset.mimeType || "image/jpeg",
        text.trim(),
      );
      setText("");
    }
  };

  const handlePickDocument = async () => {
    const res = await DocumentPicker.getDocumentAsync({});
    if (!res.canceled && res.assets[0]) {
      const doc = res.assets[0];
      await onSendFile(
        doc.uri,
        doc.name,
        doc.mimeType || "application/octet-stream",
        text.trim(),
      );
      setText("");
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={Platform.OS === "ios" ? 90 : 0}
    >
      <View style={styles.inputBar}>
        <TouchableOpacity
          onPress={handlePickImage}
          disabled={sending}
          style={styles.attachBtn}
        >
          <Text style={styles.attachIcon}>🖼️</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={handlePickDocument}
          disabled={sending}
          style={styles.attachBtn}
        >
          <Text style={styles.attachIcon}>📎</Text>
        </TouchableOpacity>

        <TextInput
          style={styles.input}
          value={text}
          editable={!sending}
          placeholder={t("chats.messagePlaceholder")}
          onChangeText={(val) => {
            setText(val);
            onTyping(val.length > 0);
          }}
        />

        <TouchableOpacity
          onPress={handleTextSubmit}
          disabled={sending || !text.trim()}
          style={[
            styles.sendBtn,
            (!text.trim() || sending) && styles.sendBtnDisabled,
          ]}
        >
          {sending ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.sendText}>➤</Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
};
