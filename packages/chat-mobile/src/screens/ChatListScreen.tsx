import React from "react";
import {
  FlatList,
  SafeAreaView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useTranslation } from "react-i18next";
import { chatListStyles as styles } from "../styles/chatList.styles";

export interface MobileChatItem {
  id: string;
  type: "PRIVATE" | "GROUP";
  title: string | null;
  unreadCount?: number;
  members: Array<{
    userId: string;
    role: "OWNER" | "ADMIN" | "MEMBER" | "READONLY";
    encryptedGroupKey: string | null;
    lastReadAt?: string;
    user: {
      id: string;
      displayName: string;
      avatarUrl?: string | null;
      publicKey: string | null;
    };
  }>;
}

interface ChatListScreenProps {
  currentUserId: string;
  hasCustomPin: boolean;
  chats: MobileChatItem[];
  onlineUserIds: Set<string>;
  onSelectChat: (chat: MobileChatItem) => void;
  onOpenNewChat: () => void;
  onLockChat: () => void;
}

export const ChatListScreen: React.FC<ChatListScreenProps> = ({
  currentUserId,
  hasCustomPin,
  chats,
  onlineUserIds,
  onSelectChat,
  onOpenNewChat,
  onLockChat,
}) => {
  const { t } = useTranslation();

  const renderItem = ({ item }: { item: MobileChatItem }) => {
    const peer =
      item.type === "PRIVATE"
        ? item.members.find((m) => m.userId !== currentUserId)?.user
        : null;

    const title =
      item.type === "GROUP"
        ? item.title || "Group"
        : peer?.displayName || "User";
    const isOnline = peer ? onlineUserIds.has(peer.id) : false;
    const unread = item.unreadCount || 0;
    const initials = title.slice(0, 2).toUpperCase();

    return (
      <TouchableOpacity
        style={styles.chatRow}
        onPress={() => onSelectChat(item)}
      >
        <View style={styles.avatarWrap}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          {item.type === "PRIVATE" && isOnline && (
            <View style={styles.onlineDot} />
          )}
        </View>

        <View style={styles.chatInfo}>
          <Text style={styles.chatTitle} numberOfLines={1}>
            {item.type === "GROUP" ? `👥 ${title}` : title}
          </Text>
          <Text style={styles.chatSubtitle}>
            {item.type === "PRIVATE"
              ? isOnline
                ? t("common.online")
                : t("common.offline")
              : `${item.members.length} уч.`}
          </Text>
        </View>

        {unread > 0 && (
          <View style={styles.unreadBadge}>
            <Text style={styles.unreadText}>
              {unread > 99 ? "99+" : unread}
            </Text>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>{t("chats.title")}</Text>
        <View style={styles.headerActions}>
          <TouchableOpacity style={styles.iconBtn} onPress={onOpenNewChat}>
            <Text style={styles.iconBtnText}>＋</Text>
          </TouchableOpacity>
          {hasCustomPin && (
            <TouchableOpacity
              style={[styles.iconBtn, styles.lockBtn]}
              onPress={onLockChat}
            >
              <Text style={styles.iconBtnText}>🔒</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {chats.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyText}>{t("chats.noChats")}</Text>
        </View>
      ) : (
        <FlatList
          data={chats}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
        />
      )}
    </SafeAreaView>
  );
};
