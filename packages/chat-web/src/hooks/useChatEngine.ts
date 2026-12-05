import { useCallback, useMemo, useState } from "react";
import { ChatCryptoService } from "@chat/core";
import { ChatApiClient, type TokenProvider } from "../services/api.client";
import { KeyStorageService } from "../services/key-storage.service";
import { type RawMessage } from "../components/MessageBubble";
import { type ChatItem } from "../types/chat.types";
import { useAuthAndKeys } from "./useAuthAndKeys";
import { useChatSocket } from "./useChatSocket";
import { useChatActions } from "./useChatActions";

export function useChatEngine(apiUrl: string, getAccessToken: TokenProvider) {
  const cryptoService = useMemo(() => new ChatCryptoService(), []);
  const keyStorage = useMemo(() => new KeyStorageService(), []);
  const apiClient = useMemo(
    () => new ChatApiClient(apiUrl, getAccessToken),
    [apiUrl, getAccessToken],
  );

  const [chats, setChats] = useState<ChatItem[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<RawMessage[]>([]);

  const auth = useAuthAndKeys(apiClient, cryptoService, keyStorage);

  const socket = useChatSocket({
    apiUrl,
    getAccessToken,
    enabled: Boolean(auth.unlockedKeys),
    profileId: auth.profile?.id,
    activeChatId,
    setChats,
    setMessages,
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
    setMessages,
    emitSendMessage: socket.emitSendMessage,
    emitTyping: socket.emitTyping,
    emitJoinAndRead: socket.emitJoinAndRead,
  });

  const lockChat = useCallback(async () => {
    await auth.lockChat();
    setActiveChatId(null);
  }, [auth]);

  const activeChat = chats.find((c) => c.id === activeChatId) || null;

  return {
    profile: auth.profile,
    unlockedKeys: auth.unlockedKeys,
    loading: auth.loading,
    submitPin: auth.submitPin,
    lockChat,
    chats,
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
