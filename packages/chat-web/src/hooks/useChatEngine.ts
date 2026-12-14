import React, { useCallback, useMemo, useState } from "react";
import { ChatCryptoService } from "@chat/core";
import { ChatApiClient, type TokenProvider } from "../services/api.client";
import { KeyStorageService } from "../services/key-storage.service";
import { type RawMessage } from "../components/MessageBubble";
import { type ChatItem } from "../types/chat.types";
import { useAuthAndKeys } from "./useAuthAndKeys";
import { useChatSocket } from "./useChatSocket";
import { useChatActions } from "./useChatActions";

const ACTIVE_CHAT_STORAGE_KEY = "ec_active_chat_id";

export function useChatEngine(apiUrl: string, getAccessToken: TokenProvider) {
  const cryptoService = useMemo(() => new ChatCryptoService(), []);
  const keyStorage = useMemo(() => new KeyStorageService(), []);
  const apiClient = useMemo(
    () => new ChatApiClient(apiUrl, getAccessToken),
    [apiUrl, getAccessToken],
  );

  const [chats, setChats] = useState<ChatItem[]>([]);
  const [activeChatId, setActiveChatIdState] = useState<string | null>(() =>
    localStorage.getItem(ACTIVE_CHAT_STORAGE_KEY),
  );
  const [messages, setMessages] = useState<RawMessage[]>([]);

  const setActiveChatId: React.Dispatch<React.SetStateAction<string | null>> =
    useCallback((value) => {
      setActiveChatIdState((prev) => {
        const next = typeof value === "function" ? value(prev) : value;
        if (next) {
          localStorage.setItem(ACTIVE_CHAT_STORAGE_KEY, next);
        } else {
          localStorage.removeItem(ACTIVE_CHAT_STORAGE_KEY);
        }
        return next;
      });
    }, []);

  const auth = useAuthAndKeys(apiClient, cryptoService, keyStorage);

  const socket = useChatSocket({
    apiUrl,
    getAccessToken,
    enabled: Boolean(auth.unlockedKeys),
    profileId: auth.profile?.id,
    activeChatId,
    setChats,
    setMessages,
    onChatDeleted: (deletedChatId) => {
      if (activeChatId === deletedChatId) {
        setActiveChatId(null);
      }
    },
  });

  const actions = useChatActions({
    apiClient,
    cryptoService,
    profile: auth.profile,
    setProfile: auth.setProfile,
    unlockedKeys: auth.unlockedKeys,
    chats,
    setChats,
    activeChatId,
    setActiveChatId,
    messages,
    setMessages,
    emitSendMessage: socket.emitSendMessage,
    emitEditMessage: socket.emitEditMessage,
    emitDeleteMessage: socket.emitDeleteMessage,
    emitToggleReaction: socket.emitToggleReaction,
    emitTyping: socket.emitTyping,
    emitJoinAndRead: socket.emitJoinAndRead,
  });

  const lockChat = useCallback(async () => {
    await auth.lockChat();
    setActiveChatId(null);
  }, [auth, setActiveChatId]);

  const sortedChats = useMemo(() => {
    const getPinTime = (c: ChatItem): number | null => {
      const rawPin =
        c.pinnedAt !== undefined
          ? c.pinnedAt
          : (c.members.find((m) => m.userId === auth.profile?.id)?.pinnedAt ??
            null);
      return rawPin ? new Date(rawPin).getTime() : null;
    };

    const pinned = chats
      .filter((c) => getPinTime(c) !== null)
      .sort((a, b) => (getPinTime(b) ?? 0) - (getPinTime(a) ?? 0));

    const regular = chats.filter((c) => getPinTime(c) === null);
    return [...pinned, ...regular];
  }, [chats, auth.profile?.id]);

  const pinnedChatIds = useMemo(
    () =>
      sortedChats
        .filter((c) =>
          Boolean(
            c.pinnedAt !== undefined
              ? c.pinnedAt
              : c.members.find((m) => m.userId === auth.profile?.id)?.pinnedAt,
          ),
        )
        .map((c) => c.id),
    [sortedChats, auth.profile?.id],
  );

  const activeChat = sortedChats.find((c) => c.id === activeChatId) || null;

  return {
    profile: auth.profile,
    unlockedKeys: auth.unlockedKeys,
    loading: auth.loading,
    submitPin: auth.submitPin,
    lockChat,
    chats: sortedChats,
    pinnedChatIds,
    activeChat,
    messages,
    setActiveChatId,
    typingUser: socket.typingUser,
    onlineUserIds: socket.onlineUserIds,
    cryptoService,
    apiClient,
    ...actions,
  };
}
