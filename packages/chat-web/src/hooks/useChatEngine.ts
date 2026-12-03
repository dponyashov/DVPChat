import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { io, Socket } from "socket.io-client";
import { ChatCryptoService, type UserKeyBundle } from "@chat/core";
import { ChatApiClient, type TokenProvider } from "../services/api.client";
import type { RawMessage } from "../components/MessageBubble";
import type {
  ChatItem,
  SearchUserResult,
  UserProfile,
} from "../types/chat.types";

export function useChatEngine(apiUrl: string, getAccessToken: TokenProvider) {
  const { t, i18n } = useTranslation();
  const cryptoService = useMemo(() => new ChatCryptoService(), []);
  const apiClient = useMemo(
    () => new ChatApiClient(apiUrl, getAccessToken),
    [apiUrl, getAccessToken],
  );

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [unlockedKeys, setUnlockedKeys] = useState<UserKeyBundle | null>(null);
  const [loading, setLoading] = useState(true);

  const [chats, setChats] = useState<ChatItem[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [activeChatKey, setActiveChatKey] = useState<CryptoKey | null>(null);
  const [messages, setMessages] = useState<RawMessage[]>([]);
  const [typingUser, setTypingUser] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);

  // 1. Загрузка профиля и синхронизация языка
  useEffect(() => {
    apiClient
      .request<UserProfile>("/api/users/me")
      .then((user) => {
        setProfile(user);
        if (user.language) i18n.changeLanguage(user.language);
      })
      .catch((err) => console.error("Auth error:", err))
      .finally(() => setLoading(false));
  }, [apiClient, i18n]);

  // 2. Генерация или разблокировка ключей по PIN-коду
  const submitPin = async (pinCode: string): Promise<string | null> => {
    if (!profile || pinCode.length < 4) return t("encryption.pinPlaceholder");

    try {
      if (!profile.encryptedPrivateKey || !profile.keySalt) {
        const generated =
          await cryptoService.generateAndEncryptUserKeys(pinCode);
        await apiClient.request("/api/users/me/keys", {
          method: "PATCH",
          body: JSON.stringify({
            publicKey: generated.publicKey,
            encryptedPrivateKey: generated.encryptedPrivateKey,
            keySalt: generated.keySalt,
          }),
        });
        setProfile({
          ...profile,
          publicKey: generated.publicKey,
          encryptedPrivateKey: generated.encryptedPrivateKey,
          keySalt: generated.keySalt,
        });
        setUnlockedKeys(generated.unlockedKeys);
      } else {
        const keys = await cryptoService.unlockPrivateKeys(
          profile.encryptedPrivateKey,
          profile.keySalt,
          pinCode,
        );
        setUnlockedKeys(keys);
      }
      return null;
    } catch {
      return t("encryption.wrongPin");
    }
  };

  // 3. Подключение WebSockets и загрузка списка диалогов
  useEffect(() => {
    if (!unlockedKeys || !profile) return;
    let socket: Socket;

    async function initRealtime() {
      const chatList = await apiClient.request<ChatItem[]>("/api/chats");
      setChats(chatList);

      const token = await getAccessToken();
      socket = io(apiUrl || window.location.origin, {
        auth: { token },
        transports: ["websocket"],
      });

      socket.on("message:new", (msg: RawMessage) => {
        setMessages((prev) =>
          msg.chatId === activeChatId && !prev.some((m) => m.id === msg.id)
            ? [...prev, msg]
            : prev,
        );
      });

      socket.on(
        "chat:typing",
        (data: {
          chatId: string;
          userId: string;
          displayName: string;
          isTyping: boolean;
        }) => {
          if (data.chatId === activeChatId && data.userId !== profile?.id) {
            setTypingUser(data.isTyping ? data.displayName : null);
          }
        },
      );

      socketRef.current = socket;
    }

    initRealtime();
    return () => {
      socket?.disconnect();
    };
  }, [unlockedKeys, profile, apiClient, apiUrl, getAccessToken, activeChatId]);

  // 4. Открытие выбранного чата и деривация ключа шифрования
  const activeChat = chats.find((c) => c.id === activeChatId) || null;

  useEffect(() => {
    if (!activeChat || !unlockedKeys || !profile) {
      setActiveChatKey(null);
      setMessages([]);
      return;
    }

    async function loadChatData() {
      try {
        let aesKey: CryptoKey;
        if (activeChat!.type === "PRIVATE") {
          const peer = activeChat!.members.find(
            (m) => m.userId !== profile!.id,
          );
          if (!peer?.user.publicKey) return;
          aesKey = await cryptoService.derivePrivateChatKey(
            unlockedKeys!.ecdhPrivateJwk,
            peer.user.publicKey,
          );
        } else {
          const myMember = activeChat!.members.find(
            (m) => m.userId === profile!.id,
          );
          if (!myMember?.encryptedGroupKey) return;
          aesKey = await cryptoService.decryptGroupKey(
            myMember.encryptedGroupKey,
            unlockedKeys!.rsaPrivateJwk,
          );
        }

        setActiveChatKey(aesKey);
        const history = await apiClient.request<RawMessage[]>(
          `/api/chats/${activeChat!.id}/messages`,
        );
        setMessages(history.reverse());
        socketRef.current?.emit("chat:join", { chatId: activeChat!.id });
      } catch (err) {
        console.error("Failed to open chat:", err);
      }
    }

    loadChatData();
  }, [activeChat, unlockedKeys, profile, cryptoService, apiClient]);

  // 5. Действия пользователя
  const changeLanguage = async (lang: string) => {
    await i18n.changeLanguage(lang);
    const updated = await apiClient.request<UserProfile>(
      "/api/users/me/settings",
      {
        method: "PATCH",
        body: JSON.stringify({ language: lang }),
      },
    );
    setProfile(updated);
  };

  const searchUsers = async (query: string): Promise<SearchUserResult[]> => {
    if (query.trim().length < 2) return [];
    const res = await apiClient.request<SearchUserResult[]>(
      `/api/users/search?q=${encodeURIComponent(query)}`,
    );
    return res.filter((u) => u.publicKey);
  };

  const createChat = async (
    selectedUsers: SearchUserResult[],
    groupTitle: string,
  ) => {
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
  };

  const sendMessage = (payload: { ciphertext: string; iv: string }) => {
    if (!activeChatId) return;
    socketRef.current?.emit("message:send", {
      chatId: activeChatId,
      ...payload,
    });
  };

  const sendTyping = (isTyping: boolean) => {
    if (!activeChatId) return;
    socketRef.current?.emit("chat:typing", { chatId: activeChatId, isTyping });
  };

  return {
    profile,
    unlockedKeys,
    loading,
    chats,
    activeChat,
    activeChatKey,
    messages,
    typingUser,
    cryptoService,
    apiClient,
    setActiveChatId,
    submitPin,
    changeLanguage,
    searchUsers,
    createChat,
    sendMessage,
    sendTyping,
  };
}
