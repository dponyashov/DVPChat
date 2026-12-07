import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChatCryptoService } from "@chat/core";
import { ChatApiClient } from "../services/api.client";
import { type StoredCryptoKeys } from "../services/key-storage.service";
import { type RawMessage } from "../components/MessageBubble";
import {
  type ChatItem,
  type SearchUserResult,
  type UserProfile,
} from "../types/chat.types";

interface UseChatActionsParams {
  apiClient: ChatApiClient;
  cryptoService: ChatCryptoService;
  profile: UserProfile | null;
  setProfile: React.Dispatch<React.SetStateAction<UserProfile | null>>;
  unlockedKeys: StoredCryptoKeys | null;
  chats: ChatItem[];
  setChats: React.Dispatch<React.SetStateAction<ChatItem[]>>;
  activeChatId: string | null;
  setActiveChatId: React.Dispatch<React.SetStateAction<string | null>>;
  setMessages: React.Dispatch<React.SetStateAction<RawMessage[]>>;
  emitSendMessage: (p: {
    chatId: string;
    clientMessageId: string;
    ciphertext: string;
    iv: string;
  }) => void;
  emitTyping: (chatId: string, isTyping: boolean) => void;
  emitJoinAndRead: (chatId: string) => void;
  emitEditMessage: (p: {
    messageId: string;
    ciphertext: string;
    iv: string;
  }) => void;
  emitDeleteMessage: (messageId: string) => void;
  emitToggleReaction: (messageId: string, emoji: string) => void;
}

export function useChatActions({
  apiClient,
  cryptoService,
  profile,
  setProfile,
  unlockedKeys,
  chats,
  setChats,
  activeChatId,
  setActiveChatId,
  setMessages,
  emitSendMessage,
  emitEditMessage,
  emitDeleteMessage,
  emitToggleReaction,
  emitTyping,
  emitJoinAndRead,
}: UseChatActionsParams) {
  const { i18n } = useTranslation();
  const [activeChatKey, setActiveChatKey] = useState<CryptoKey | null>(null);

  // Загрузка списка чатов при входе
  useEffect(() => {
    if (!unlockedKeys || !profile) return;
    apiClient
      .request<ChatItem[]>("/api/chats")
      .then(setChats)
      .catch(console.error);
  }, [unlockedKeys, profile?.id, apiClient, setChats]);

  const loadedChatIdRef = useRef<string | null>(null);

  // Загрузка истории и ключа выбранного чата
  useEffect(() => {
    if (!activeChatId || !unlockedKeys || !profile) {
      loadedChatIdRef.current = null;
      setActiveChatKey(null);
      setMessages([]);
      return;
    }

    const currentChat = chats.find((c) => c.id === activeChatId);
    if (!currentChat) return;

    // Если этот чат уже загружен и ключ расшифрован — повторно не грузим при обновлении списка чатов
    if (loadedChatIdRef.current === activeChatId && activeChatKey) {
      return;
    }

    let cancelled = false;

    async function loadChatData() {
      try {
        let aesKey: CryptoKey;
        if (currentChat!.type === "PRIVATE") {
          const peer = currentChat!.members.find(
            (m) => m.userId !== profile!.id,
          );
          if (!peer?.user.publicKey) return;
          aesKey = await cryptoService.derivePrivateChatKey(
            unlockedKeys!.ecdhPrivateKey,
            peer.user.publicKey,
          );
        } else {
          const myMember = currentChat!.members.find(
            (m) => m.userId === profile!.id,
          );
          if (!myMember?.encryptedGroupKey) return;
          aesKey = await cryptoService.decryptGroupKey(
            myMember.encryptedGroupKey,
            unlockedKeys!.rsaPrivateKey,
          );
        }

        const history = await apiClient.request<RawMessage[]>(
          `/api/chats/${currentChat!.id}/messages`,
        );
        if (cancelled) return;

        loadedChatIdRef.current = currentChat!.id;
        setActiveChatKey(aesKey);
        setMessages(
          [...history].reverse().map((m) => ({ ...m, status: "sent" })),
        );
        setChats((prev) =>
          prev.map((c) =>
            c.id === currentChat!.id ? { ...c, unreadCount: 0 } : c,
          ),
        );
        emitJoinAndRead(currentChat!.id);
      } catch (err) {
        console.error("Failed to open chat:", err);
      }
    }

    loadChatData();
    return () => {
      cancelled = true;
    };
  }, [activeChatId, unlockedKeys, profile?.id, chats]);

  const sendMessage = useCallback(
    (payload: { ciphertext: string; iv: string }) => {
      if (!activeChatId || !profile) return;
      const clientMessageId = `temp_${Date.now()}_${Math.random()}`;

      const optimisticMsg: RawMessage = {
        id: clientMessageId,
        chatId: activeChatId,
        senderId: profile.id,
        ciphertext: payload.ciphertext,
        iv: payload.iv,
        createdAt: new Date().toISOString(),
        status: "sending",
        sender: {
          id: profile.id,
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl,
        },
      };

      setMessages((prev) => [...prev, optimisticMsg]);
      emitSendMessage({ chatId: activeChatId, clientMessageId, ...payload });
    },
    [activeChatId, profile, setMessages, emitSendMessage],
  );

  const sendTyping = useCallback(
    (isTyping: boolean) => {
      if (activeChatId) emitTyping(activeChatId, isTyping);
    },
    [activeChatId, emitTyping],
  );

  const updateProfile = useCallback(
    async (data: { displayName?: string; language?: string }) => {
      if (data.language) await i18n.changeLanguage(data.language);
      const updated = await apiClient.request<UserProfile>(
        "/api/users/me/settings",
        {
          method: "PATCH",
          body: JSON.stringify(data),
        },
      );
      setProfile(updated);

      if (data.displayName) {
        setChats((prev) =>
          prev.map((chat) => ({
            ...chat,
            members: chat.members.map((m) =>
              m.userId === updated.id
                ? {
                    ...m,
                    user: { ...m.user, displayName: updated.displayName },
                  }
                : m,
            ),
          })),
        );
      }
    },
    [apiClient, i18n, setProfile, setChats],
  );

  const uploadAvatar = useCallback(
    async (file: File) => {
      const objectKey = await apiClient.uploadAvatar(file);
      const updated = await apiClient.request<UserProfile>(
        "/api/users/me/settings",
        {
          method: "PATCH",
          body: JSON.stringify({ avatarUrl: objectKey }),
        },
      );
      setProfile(updated);
    },
    [apiClient, setProfile],
  );

  const uploadGroupAvatar = useCallback(
    async (chatId: string, file: File) => {
      const objectKey = await apiClient.uploadAvatar(file);
      await apiClient.request(`/api/chats/${chatId}`, {
        method: "PATCH",
        body: JSON.stringify({ avatarUrl: objectKey }),
      });
      setChats((prev) =>
        prev.map((c) => (c.id === chatId ? { ...c, avatarUrl: objectKey } : c)),
      );
    },
    [apiClient, setChats],
  );

  const searchUsers = useCallback(
    async (query: string): Promise<SearchUserResult[]> => {
      if (query.trim().length < 2) return [];
      const res = await apiClient.request<SearchUserResult[]>(
        `/api/users/search?q=${encodeURIComponent(query)}`,
      );
      return res.filter((u) => u.publicKey);
    },
    [apiClient],
  );

  const createChat = useCallback(
    async (selectedUsers: SearchUserResult[], groupTitle: string) => {
      if (!profile || !profile.publicKey || selectedUsers.length === 0) return;

      if (selectedUsers.length === 1 && !groupTitle.trim()) {
        const chat = await apiClient.request<ChatItem>("/api/chats/private", {
          method: "POST",
          body: JSON.stringify({ targetUserId: selectedUsers[0].id }),
        });
        setChats((prev) =>
          prev.some((c) => c.id === chat.id) ? prev : [chat, ...prev],
        );
        setActiveChatId(chat.id);
      } else {
        const groupKey = await cryptoService.generateGroupKey();
        const allParticipants = [
          { id: profile.id, publicKey: profile.publicKey },
          ...selectedUsers.map((u) => ({ id: u.id, publicKey: u.publicKey! })),
        ];

        const membersPayload = await Promise.all(
          allParticipants.map(async (u) => ({
            userId: u.id,
            encryptedGroupKey: await cryptoService.encryptGroupKeyForMember(
              groupKey,
              u.publicKey,
            ),
          })),
        );

        const chat = await apiClient.request<ChatItem>("/api/chats/group", {
          method: "POST",
          body: JSON.stringify({
            title: groupTitle.trim() || "Group Chat",
            members: membersPayload,
          }),
        });
        setChats((prev) => [chat, ...prev]);
        setActiveChatId(chat.id);
      }
    },
    [profile, apiClient, cryptoService, setChats, setActiveChatId],
  );

  const addGroupMember = useCallback(
    async (chatId: string, targetUser: SearchUserResult) => {
      if (!activeChatKey || !targetUser.publicKey) return;
      const encryptedGroupKey = await cryptoService.encryptGroupKeyForMember(
        activeChatKey,
        targetUser.publicKey,
      );
      await apiClient.request(`/api/chats/${chatId}/members`, {
        method: "POST",
        body: JSON.stringify({ userId: targetUser.id, encryptedGroupKey }),
      });
      const updated = await apiClient.request<ChatItem[]>("/api/chats");
      setChats(updated);
    },
    [activeChatKey, cryptoService, apiClient, setChats],
  );

  const changeMemberRole = useCallback(
    async (
      chatId: string,
      targetUserId: string,
      role: "ADMIN" | "MEMBER" | "READONLY",
    ) => {
      await apiClient.request(
        `/api/chats/${chatId}/members/${targetUserId}/role`,
        {
          method: "PATCH",
          body: JSON.stringify({ role }),
        },
      );
      const updated = await apiClient.request<ChatItem[]>("/api/chats");
      setChats(updated);
    },
    [apiClient, setChats],
  );

  const removeGroupMember = useCallback(
    async (chatId: string, targetUserId: string) => {
      await apiClient.request(`/api/chats/${chatId}/members/${targetUserId}`, {
        method: "DELETE",
      });
      if (targetUserId === profile?.id) {
        setChats((prev) => prev.filter((c) => c.id !== chatId));
        setActiveChatId(null);
      } else {
        const updated = await apiClient.request<ChatItem[]>("/api/chats");
        setChats(updated);
      }
    },
    [apiClient, profile?.id, setChats, setActiveChatId],
  );

  const editMessage = useCallback(
    (messageId: string, payload: { ciphertext: string; iv: string }) => {
      emitEditMessage({ messageId, ...payload });
    },
    [emitEditMessage],
  );

  const deleteMessage = useCallback(
    (messageId: string) => {
      emitDeleteMessage(messageId);
    },
    [emitDeleteMessage],
  );

  const toggleReaction = useCallback(
    (messageId: string, emoji: string) => {
      emitToggleReaction(messageId, emoji);
    },
    [emitToggleReaction],
  );

  const forwardMessage = useCallback(
    async (
      targetChat: ChatItem,
      decryptedPayload: {
        text?: string;
        attachment?: any;
      },
      authorName?: string,
    ) => {
      if (!unlockedKeys || !profile) return;

      let targetAesKey: CryptoKey;
      if (targetChat.type === "PRIVATE") {
        const peer = targetChat.members.find((m) => m.userId !== profile.id);
        if (!peer?.user.publicKey) return;
        targetAesKey = await cryptoService.derivePrivateChatKey(
          unlockedKeys.ecdhPrivateKey,
          peer.user.publicKey,
        );
      } else {
        const myMember = targetChat.members.find(
          (m) => m.userId === profile.id,
        );
        if (!myMember?.encryptedGroupKey) return;
        targetAesKey = await cryptoService.decryptGroupKey(
          myMember.encryptedGroupKey,
          unlockedKeys.rsaPrivateKey,
        );
      }

      const forwardJson = JSON.stringify({
        text: decryptedPayload.text || "",
        ...(decryptedPayload.attachment
          ? { attachment: decryptedPayload.attachment }
          : {}),
        ...(authorName ? { forwardedFrom: { senderName: authorName } } : {}),
      });

      const { ciphertext, iv } = await cryptoService.encryptMessage(
        forwardJson,
        targetAesKey,
      );

      const clientMessageId = `temp_${Date.now()}_${Math.random()}`;
      emitSendMessage({
        chatId: targetChat.id,
        clientMessageId,
        ciphertext,
        iv,
      });
      setActiveChatId(targetChat.id);
    },
    [unlockedKeys, profile, cryptoService, emitSendMessage, setActiveChatId],
  );

  return {
    activeChatKey,
    sendMessage,
    sendTyping,
    updateProfile,
    uploadAvatar,
    uploadGroupAvatar,
    searchUsers,
    createChat,
    addGroupMember,
    changeMemberRole,
    removeGroupMember,
    editMessage,
    deleteMessage,
    toggleReaction,
    forwardMessage,
  };
}
