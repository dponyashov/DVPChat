import "./src/polyfills"; // <-- Обязательно первой строкой для работы Web Crypto API
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, SafeAreaView } from "react-native";
import { useTranslation } from "react-i18next";
import { io, type Socket } from "socket.io-client";
import { ChatCryptoService, type UserKeyBundle } from "@chat/core";
import "./src/i18n";
import { MobileKeyStorageService } from "./src/services/secure-key-storage";
import { registerForPushNotifications } from "./src/services/push.service";
import { MobilePinScreen } from "./src/components/MobilePinScreen";
import {
  ChatListScreen,
  type MobileChatItem,
} from "./src/screens/ChatListScreen";
import { ChatRoomScreen } from "./src/screens/ChatRoomScreen";
import { type MobileMessage } from "./src/components/MobileMessageBubble";

export interface MobileChatAppProps {
  apiBaseUrl?: string;
  getAccessToken: () => Promise<string | null>;
}

export const MobileChatApp: React.FC<MobileChatAppProps> = ({
  apiBaseUrl = process.env.EXPO_PUBLIC_CHAT_API_URL || "",
  getAccessToken,
}) => {
  if (!apiBaseUrl) {
    throw new Error("EXPO_PUBLIC_CHAT_API_URL is not defined in .env");
  }
  const { i18n } = useTranslation();
  const cryptoService = useMemo(() => new ChatCryptoService(), []);
  const keyStorage = useMemo(() => new MobileKeyStorageService(), []);

  const [profile, setProfile] = useState<any>(null);
  const [keys, setKeys] = useState<UserKeyBundle | null>(null);
  const [loading, setLoading] = useState(true);

  const [chats, setChats] = useState<MobileChatItem[]>([]);
  const [activeChat, setActiveChat] = useState<MobileChatItem | null>(null);
  const [activeChatKey, setActiveChatKey] = useState<CryptoKey | null>(null);
  const [messages, setMessages] = useState<MobileMessage[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [typingUser, setTypingUser] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const activeChatIdRef = useRef<string | null>(null);
  activeChatIdRef.current = activeChat?.id || null;

  const apiRequest = async (path: string, opts: RequestInit = {}) => {
    const token = await getAccessToken();
    const res = await fetch(`${apiBaseUrl}${path}`, {
      ...opts,
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...(opts.headers || {}),
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  };

  // 1. Загрузка профиля и ключей
  useEffect(() => {
    apiRequest("/api/users/me")
      .then(async (user) => {
        setProfile(user);
        if (user.language) i18n.changeLanguage(user.language);

        const cached = await keyStorage.loadKeys(user.id);
        if (cached) {
          setKeys(cached);
          return;
        }
        if (user.encryptedPrivateKey && user.keySalt && !user.hasCustomPin) {
          const unlocked = await cryptoService.unlockPrivateKeys(
            user.encryptedPrivateKey,
            user.keySalt,
            `${user.id}:${user.oauthSub}`,
          );
          await keyStorage.saveKeys(user.id, unlocked);
          setKeys(unlocked);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const handlePinSubmit = async (pin?: string): Promise<string | null> => {
    if (!profile) return null;
    const useCustom = Boolean(pin && pin.trim().length > 0);
    const secret = useCustom
      ? pin!.trim()
      : `${profile.id}:${profile.oauthSub}`;
    try {
      if (!profile.encryptedPrivateKey) {
        const gen = await cryptoService.generateAndEncryptUserKeys(secret);
        await apiRequest("/api/users/me/keys", {
          method: "PATCH",
          body: JSON.stringify({
            publicKey: gen.publicKey,
            encryptedPrivateKey: gen.encryptedPrivateKey,
            keySalt: gen.keySalt,
            hasCustomPin: useCustom,
          }),
        });
        await keyStorage.saveKeys(profile.id, gen.unlockedKeys);
        setProfile({ ...profile, ...gen, hasCustomPin: useCustom });
        setKeys(gen.unlockedKeys);
      } else {
        const unlocked = await cryptoService.unlockPrivateKeys(
          profile.encryptedPrivateKey,
          profile.keySalt,
          secret,
        );
        await keyStorage.saveKeys(profile.id, unlocked);
        setKeys(unlocked);
      }
      return null;
    } catch {
      return "Invalid PIN";
    }
  };

  // 2. Регистрация Push-уведомлений и подключение WebSockets
  useEffect(() => {
    if (!keys || !profile) return;

    registerForPushNotifications(apiRequest).catch(console.error);
    apiRequest("/api/chats").then(setChats).catch(console.error);

    const socket = io(apiBaseUrl, {
      auth: async (cb) => cb({ token: await getAccessToken() }),
      transports: ["websocket"],
    });

    socket.on("users:online_list", (ids: string[]) =>
      setOnlineUserIds(new Set(ids)),
    );
    socket.on("user:status", (d: { userId: string; status: string }) => {
      setOnlineUserIds((prev) => {
        const next = new Set(prev);
        d.status === "online" ? next.add(d.userId) : next.delete(d.userId);
        return next;
      });
    });

    socket.on(
      "message:new",
      (msg: MobileMessage & { clientMessageId?: string }) => {
        if (msg.chatId !== activeChatIdRef.current) {
          if (msg.senderId !== profile.id) {
            setChats((prev) =>
              prev.map((c) =>
                c.id === msg.chatId
                  ? { ...c, unreadCount: (c.unreadCount || 0) + 1 }
                  : c,
              ),
            );
          }
          return;
        }
        setMessages((prev) => {
          if (
            msg.clientMessageId &&
            prev.some((m) => m.id === msg.clientMessageId)
          ) {
            return prev.map((m) =>
              m.id === msg.clientMessageId ? { ...msg, status: "sent" } : m,
            );
          }
          return prev.some((m) => m.id === msg.id)
            ? prev
            : [...prev, { ...msg, status: "sent" }];
        });
        if (msg.senderId !== profile.id)
          socket.emit("chat:read", { chatId: msg.chatId });
      },
    );

    socket.on("chat:typing", (d: any) => {
      if (d.chatId === activeChatIdRef.current && d.userId !== profile.id) {
        setTypingUser(d.isTyping ? d.displayName : null);
      }
    });

    socketRef.current = socket;
    return () => {
      socket.disconnect();
    };
  }, [keys, profile?.id]);

  // 3. Открытие чата
  const openChat = async (chat: MobileChatItem) => {
    if (!keys || !profile) return;
    let aesKey: CryptoKey;
    if (chat.type === "PRIVATE") {
      const peer = chat.members.find((m) => m.userId !== profile.id);
      if (!peer?.user.publicKey) return;
      aesKey = await cryptoService.derivePrivateChatKey(
        keys.ecdhPrivateJwk,
        peer.user.publicKey,
      );
    } else {
      const myMember = chat.members.find((m) => m.userId === profile.id);
      if (!myMember?.encryptedGroupKey) return;
      aesKey = await cryptoService.decryptGroupKey(
        myMember.encryptedGroupKey,
        keys.rsaPrivateJwk,
      );
    }

    const history: MobileMessage[] = await apiRequest(
      `/api/chats/${chat.id}/messages`,
    );
    setActiveChat(chat);
    setActiveChatKey(aesKey);
    setMessages([...history].reverse().map((m) => ({ ...m, status: "sent" })));
    setChats((prev) =>
      prev.map((c) => (c.id === chat.id ? { ...c, unreadCount: 0 } : c)),
    );
    socketRef.current?.emit("chat:join", { chatId: chat.id });
    socketRef.current?.emit("chat:read", { chatId: chat.id });
  };

  if (loading) {
    return (
      <SafeAreaView style={{ flex: 1, justifyContent: "center" }}>
        <ActivityIndicator size="large" color="#2563eb" />
      </SafeAreaView>
    );
  }

  if (!keys && profile) {
    return (
      <MobilePinScreen
        isFirstSetup={!profile.encryptedPrivateKey}
        onSubmitPin={handlePinSubmit}
      />
    );
  }

  if (activeChat && activeChatKey && profile) {
    return (
      <ChatRoomScreen
        chat={activeChat}
        currentUserId={profile.id}
        chatAesKey={activeChatKey}
        messages={messages}
        typingUser={typingUser}
        cryptoService={cryptoService}
        apiBaseUrl={apiBaseUrl}
        getToken={getAccessToken}
        onBack={() => setActiveChat(null)}
        onSendEncrypted={(payload) => {
          const clientMessageId = `tmp_${Date.now()}`;
          setMessages((prev) => [
            ...prev,
            {
              id: clientMessageId,
              chatId: activeChat.id,
              senderId: profile.id,
              ...payload,
              createdAt: new Date().toISOString(),
              status: "sending",
              sender: { id: profile.id, displayName: profile.displayName },
            },
          ]);
          socketRef.current?.emit("message:send", {
            chatId: activeChat.id,
            clientMessageId,
            ...payload,
          });
        }}
        onTyping={(isTyping) =>
          socketRef.current?.emit("chat:typing", {
            chatId: activeChat.id,
            isTyping,
          })
        }
      />
    );
  }

  return (
    <ChatListScreen
      currentUserId={profile.id}
      hasCustomPin={profile.hasCustomPin}
      chats={chats}
      onlineUserIds={onlineUserIds}
      onSelectChat={openChat}
      onOpenNewChat={() => {}}
      onLockChat={async () => {
        await keyStorage.clearKeys(profile.id);
        setKeys(null);
      }}
    />
  );
};

// Дефолтный экспорт для запуска приложения
import * as SecureStore from "expo-secure-store";
import { KeycloakAuthScreen } from "./src/screens/KeycloakAuthScreen";

const ACCESS_TOKEN_KEY = "kc_access_token";
const REFRESH_TOKEN_KEY = "kc_refresh_token";

export default function App() {
  const apiBaseUrl = process.env.EXPO_PUBLIC_CHAT_API_URL || "";
  const keycloakIssuer =
    process.env.EXPO_PUBLIC_KEYCLOAK_ISSUER || `${apiBaseUrl}/auth/realms/chat`;
  const clientId =
    process.env.EXPO_PUBLIC_KEYCLOAK_CLIENT_ID || "chat-mobile-client";

  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [bootstrapping, setBootstrapping] = useState(true);

  useEffect(() => {
    SecureStore.getItemAsync(ACCESS_TOKEN_KEY)
      .then(setAccessToken)
      .finally(() => setBootstrapping(false));
  }, []);

  const handleAuthSuccess = async (tokens: {
    accessToken: string;
    refreshToken?: string;
  }) => {
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, tokens.accessToken);
    if (tokens.refreshToken) {
      await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, tokens.refreshToken);
    }
    setAccessToken(tokens.accessToken);
  };

  if (bootstrapping) {
    return (
      <SafeAreaView style={{ flex: 1, justifyContent: "center" }}>
        <ActivityIndicator size="large" />
      </SafeAreaView>
    );
  }

  if (!accessToken) {
    return (
      <KeycloakAuthScreen
        keycloakIssuer={keycloakIssuer}
        clientId={clientId}
        onSuccess={handleAuthSuccess}
      />
    );
  }

  return (
    <MobileChatApp
      apiBaseUrl={apiBaseUrl}
      getAccessToken={async () => SecureStore.getItemAsync(ACCESS_TOKEN_KEY)}
    />
  );
}
