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

interface MessagesPageResponse {
  messages: RawMessage[];
  hasMoreOlder?: boolean;
  hasMoreNewer?: boolean;
  firstUnreadId?: string | null;
}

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
  messages: RawMessage[];
  setMessages: React.Dispatch<React.SetStateAction<RawMessage[]>>;
  emitSendMessage: (p: {
    chatId: string;
    clientMessageId: string;
    ciphertext: string;
    iv: string;
  }) => void;
  emitEditMessage: (p: {
    messageId: string;
    ciphertext: string;
    iv: string;
  }) => void;
  emitDeleteMessage: (messageId: string) => void;
  emitToggleReaction: (messageId: string, emoji: string) => void;
  emitTyping: (chatId: string, isTyping: boolean) => void;
  emitJoinAndRead: (chatId: string, skipRead?: boolean) => void;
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
  messages,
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
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [hasMoreNewer, setHasMoreNewer] = useState(false);
  const [firstUnreadId, setFirstUnreadId] = useState<string | null>(null);
  const [loadingPage, setLoadingPage] = useState(false);

  const loadedChatIdRef = useRef<string | null>(null);
  const [highlightedMessageId, setHighlightedMessageId] = useState<
    string | null
  >(null);

  // Загрузка списка бесед при входе
  useEffect(() => {
    if (!unlockedKeys || !profile) return;
    apiClient
      .request<ChatItem[]>("/api/chats")
      .then(setChats)
      .catch(console.error);
  }, [unlockedKeys, profile?.id, apiClient, setChats]);

  // Первичное открытие чата: 10 прочитанных + 10 непрочитанных
  useEffect(() => {
    if (!activeChatId || !unlockedKeys || !profile) {
      loadedChatIdRef.current = null;
      setActiveChatKey(null);
      setMessages([]);
      setHasMoreOlder(false);
      setHasMoreNewer(false);
      setFirstUnreadId(null);
      return;
    }

    const currentChat = chats.find((c) => c.id === activeChatId);
    if (!currentChat) return;

    if (loadedChatIdRef.current === activeChatId && activeChatKey) {
      return;
    }

    let cancelled = false;

    async function loadInitialWindow() {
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

        const page = await apiClient.request<MessagesPageResponse>(
          `/api/chats/${currentChat!.id}/messages?direction=around_unread&limit=10`,
        );
        if (cancelled) return;

        loadedChatIdRef.current = currentChat!.id;
        setActiveChatKey(aesKey);
        setMessages(page.messages.map((m) => ({ ...m, status: "sent" })));
        setHasMoreOlder(Boolean(page.hasMoreOlder));
        setHasMoreNewer(Boolean(page.hasMoreNewer));
        setFirstUnreadId(page.firstUnreadId || null);

        // Если все непрочитанные поместились в окно — сразу отмечаем чат прочитанным
        if (!page.hasMoreNewer) {
          setChats((prev) =>
            prev.map((c) =>
              c.id === currentChat!.id ? { ...c, unreadCount: 0 } : c,
            ),
          );
          emitJoinAndRead(currentChat!.id, false);
        } else {
          emitJoinAndRead(currentChat!.id, true);
        }
      } catch (err) {
        console.error("Failed to open chat:", err);
      }
    }

    loadInitialWindow();
    return () => {
      cancelled = true;
    };
  }, [activeChatId, unlockedKeys, profile?.id, chats]);

  // Догрузка старых сообщений при прокрутке вверх
  const loadOlderMessages = useCallback(async () => {
    if (
      !activeChatId ||
      !hasMoreOlder ||
      loadingPage ||
      messages.length === 0
    ) {
      return;
    }
    const oldestId = messages[0].id;
    setLoadingPage(true);
    try {
      const page = await apiClient.request<MessagesPageResponse>(
        `/api/chats/${activeChatId}/messages?direction=older&cursor=${oldestId}&limit=10`,
      );
      setHasMoreOlder(Boolean(page.hasMoreOlder));
      if (page.messages.length > 0) {
        setMessages((prev) => [
          ...page.messages.map((m) => ({ ...m, status: "sent" as const })),
          ...prev,
        ]);
      }
    } finally {
      setLoadingPage(false);
    }
  }, [
    activeChatId,
    hasMoreOlder,
    loadingPage,
    messages,
    apiClient,
    setMessages,
  ]);

  // Догрузка новых непрочитанных сообщений при прокрутке вниз
  const loadNewerMessages = useCallback(async () => {
    if (
      !activeChatId ||
      !hasMoreNewer ||
      loadingPage ||
      messages.length === 0
    ) {
      return;
    }
    const newestId = messages[messages.length - 1].id;
    setLoadingPage(true);
    try {
      const page = await apiClient.request<MessagesPageResponse>(
        `/api/chats/${activeChatId}/messages?direction=newer&cursor=${newestId}&limit=10`,
      );
      const stillHasNewer = Boolean(page.hasMoreNewer);
      setHasMoreNewer(stillHasNewer);

      if (page.messages.length > 0) {
        setMessages((prev) => [
          ...prev,
          ...page.messages.map((m) => ({ ...m, status: "sent" as const })),
        ]);
      }

      if (!stillHasNewer) {
        setChats((prev) =>
          prev.map((c) =>
            c.id === activeChatId ? { ...c, unreadCount: 0 } : c,
          ),
        );
        emitJoinAndRead(activeChatId, false);
      }
    } finally {
      setLoadingPage(false);
    }
  }, [
    activeChatId,
    hasMoreNewer,
    loadingPage,
    messages,
    apiClient,
    setMessages,
    setChats,
    emitJoinAndRead,
  ]);

  const sendMessage = useCallback(
    (payload: { ciphertext: string; iv: string }) => {
      if (!activeChatId || !profile) return;
      const clientMessageId = `temp_${Date.now()}_${Math.random()}`;
      setFirstUnreadId(null);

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
      decryptedPayload: { text: string; attachment?: any },
      authorName?: string,
      comment = "",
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
        text: comment,
        forwardedMessage: {
          ...(authorName ? { senderName: authorName } : {}),
          text: decryptedPayload.text || "",
          ...(decryptedPayload.attachment
            ? { attachment: decryptedPayload.attachment }
            : {}),
        },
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

  const clearAvatar = useCallback(async () => {
    const updated = await apiClient.request<UserProfile>(
      "/api/users/me/settings",
      {
        method: "PATCH",
        body: JSON.stringify({ avatarUrl: null }),
      },
    );
    setProfile(updated);
  }, [apiClient, setProfile]);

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

  const updateGroupInfo = useCallback(
    async (
      chatId: string,
      data: { title?: string; avatarUrl?: string | null },
    ) => {
      await apiClient.request(`/api/chats/${chatId}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      });
      setChats((prev) =>
        prev.map((c) =>
          c.id === chatId
            ? {
                ...c,
                ...(data.title !== undefined ? { title: data.title } : {}),
                ...(data.avatarUrl !== undefined
                  ? { avatarUrl: data.avatarUrl }
                  : {}),
              }
            : c,
        ),
      );
    },
    [apiClient, setChats],
  );

  const searchUsers = useCallback(
    async (query: string): Promise<SearchUserResult[]> => {
      const res = await apiClient.request<SearchUserResult[]>(
        `/api/users/search?q=${encodeURIComponent(query.trim())}`,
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
        setChats((prev) =>
          prev.some((c) => c.id === chat.id) ? prev : [chat, ...prev],
        );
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

  const deleteGroup = useCallback(
    async (chatId: string) => {
      await apiClient.request(`/api/chats/${chatId}`, {
        method: "DELETE",
      });
      setChats((prev) => prev.filter((c) => c.id !== chatId));
      if (activeChatId === chatId) {
        setActiveChatId(null);
      }
    },
    [apiClient, activeChatId, setChats, setActiveChatId],
  );

  const togglePinChat = useCallback(
    async (chatId: string) => {
      const res = await apiClient.request<{
        chatId: string;
        pinnedAt: string | null;
      }>(`/api/chats/${chatId}/pin`, { method: "PATCH" });

      setChats((prev) =>
        prev.map((c) =>
          c.id === chatId
            ? {
                ...c,
                pinnedAt: res.pinnedAt,
                members: c.members.map((m) =>
                  m.userId === profile?.id
                    ? { ...m, pinnedAt: res.pinnedAt }
                    : m,
                ),
              }
            : c,
        ),
      );
    },
    [apiClient, profile?.id, setChats],
  );

  const togglePinMessage = useCallback(
    async (messageId: string) => {
      if (!activeChatId) return;
      const currentChat = chats.find((c) => c.id === activeChatId);
      const nextId =
        currentChat?.pinnedMessageId === messageId ? null : messageId;

      const res = await apiClient.request<{
        chatId: string;
        pinnedMessage: RawMessage | null;
      }>(`/api/chats/${activeChatId}/pinned-message`, {
        method: "PATCH",
        body: JSON.stringify({ messageId: nextId }),
      });

      setChats((prev) =>
        prev.map((c) =>
          c.id === activeChatId
            ? {
                ...c,
                pinnedMessageId: res.pinnedMessage?.id || null,
                pinnedMessage: res.pinnedMessage,
              }
            : c,
        ),
      );
    },
    [activeChatId, chats, apiClient, setChats],
  );

  const jumpToMessage = useCallback(
    async (messageId: string) => {
      if (!activeChatId) return;

      const triggerHighlight = () => {
        setHighlightedMessageId(null);
        requestAnimationFrame(() => {
          setHighlightedMessageId(messageId);
        });
        window.setTimeout(() => {
          setHighlightedMessageId((prev) => (prev === messageId ? null : prev));
        }, 2500);
      };

      if (messages.some((m) => m.id === messageId)) {
        triggerHighlight();
        return;
      }

      try {
        const page = await apiClient.request<MessagesPageResponse>(
          `/api/chats/${activeChatId}/messages?direction=around_message&cursor=${messageId}&limit=10`,
        );
        if (page.messages.length > 0) {
          setMessages(page.messages.map((m) => ({ ...m, status: "sent" })));
          setHasMoreOlder(Boolean(page.hasMoreOlder));
          setHasMoreNewer(Boolean(page.hasMoreNewer));
          triggerHighlight();
        }
      } catch (err) {
        console.error("Failed to jump to message:", err);
      }
    },
    [activeChatId, messages, apiClient, setMessages],
  );

  const jumpToBottom = useCallback(async () => {
    if (!activeChatId) return;

    setHighlightedMessageId(null);
    setLoadingPage(true);

    try {
      const page = await apiClient.request<MessagesPageResponse>(
        `/api/chats/${activeChatId}/messages?direction=latest&limit=30`,
      );
      const latestMsgs = page.messages.map((m) => ({
        ...m,
        status: "sent" as const,
      }));

      if (latestMsgs.length > 0) {
        const existingIds = new Set(messages.map((m) => m.id));
        const hasOverlap = latestMsgs.some((m) => existingIds.has(m.id));

        if (hasOverlap) {
          setMessages((prev) => {
            const ids = new Set(prev.map((m) => m.id));
            const added = latestMsgs.filter((m) => !ids.has(m.id));
            return added.length > 0 ? [...prev, ...added] : prev;
          });
        } else {
          setHasMoreOlder(Boolean(page.hasMoreOlder));
          setMessages(latestMsgs);
        }
      }

      setHasMoreNewer(false);
      setFirstUnreadId(null);
      setChats((prev) =>
        prev.map((c) => (c.id === activeChatId ? { ...c, unreadCount: 0 } : c)),
      );
      emitJoinAndRead(activeChatId, false);
    } finally {
      setLoadingPage(false);
    }
  }, [
    activeChatId,
    messages,
    apiClient,
    setMessages,
    setChats,
    emitJoinAndRead,
  ]);

  return {
    activeChatKey,
    hasMoreOlder,
    hasMoreNewer,
    firstUnreadId,
    loadOlderMessages,
    loadNewerMessages,
    sendMessage,
    editMessage,
    deleteMessage,
    toggleReaction,
    forwardMessage,
    sendTyping,
    updateProfile,
    uploadAvatar,
    clearAvatar,
    uploadGroupAvatar,
    updateGroupInfo,
    searchUsers,
    createChat,
    addGroupMember,
    changeMemberRole,
    removeGroupMember,
    deleteGroup,
    togglePinChat,
    highlightedMessageId,
    jumpToMessage,
    togglePinMessage,
    jumpToBottom,
  };
}
