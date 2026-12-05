import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { type TokenProvider } from "../services/api.client";
import { type RawMessage } from "../components/MessageBubble";
import { type ChatItem } from "../types/chat.types";

interface UseChatSocketParams {
  apiUrl: string;
  getAccessToken: TokenProvider;
  enabled: boolean;
  profileId?: string;
  activeChatId: string | null;
  setChats: React.Dispatch<React.SetStateAction<ChatItem[]>>;
  setMessages: React.Dispatch<React.SetStateAction<RawMessage[]>>;
}

export function useChatSocket({
  apiUrl,
  getAccessToken,
  enabled,
  profileId,
  activeChatId,
  setChats,
  setMessages,
}: UseChatSocketParams) {
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());

  const socketRef = useRef<Socket | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const activeChatIdRef = useRef<string | null>(activeChatId);
  const profileIdRef = useRef<string | undefined>(profileId);
  const getAccessTokenRef = useRef<TokenProvider>(getAccessToken);

  // Храним ID уже учтённых входящих сообщений, чтобы исключить двойной подсчёт
  const processedMsgIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    activeChatIdRef.current = activeChatId;
    setTypingUser(null);
  }, [activeChatId]);

  useEffect(() => {
    profileIdRef.current = profileId;
  }, [profileId]);

  useEffect(() => {
    getAccessTokenRef.current = getAccessToken;
  }, [getAccessToken]);

  useEffect(() => {
    if (!enabled || !profileId) return;

    const socket = io(apiUrl || window.location.origin, {
      auth: async (cb) => {
        const token = await getAccessTokenRef.current();
        cb({ token });
      },
      transports: ["websocket"],
    });

    socket.on("users:online_list", (ids: string[]) => {
      setOnlineUserIds(new Set(ids));
    });

    socket.on(
      "user:status",
      (data: { userId: string; status: "online" | "offline" }) => {
        setOnlineUserIds((prev) => {
          const next = new Set(prev);
          if (data.status === "online") next.add(data.userId);
          else next.delete(data.userId);
          return next;
        });
      },
    );

    socket.on(
      "message:new",
      (msg: RawMessage & { clientMessageId?: string }) => {
        // Игнорируем дубликат, если это сообщение уже было обработано
        if (processedMsgIdsRef.current.has(msg.id)) {
          return;
        }
        processedMsgIdsRef.current.add(msg.id);

        const currentChatId = activeChatIdRef.current;
        const myId = profileIdRef.current;

        // Если сообщение пришло в закрытый чат от собеседника — прибавляем ровно 1
        if (msg.chatId !== currentChatId) {
          if (msg.senderId !== myId) {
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

        // Если чат открыт — добавляем сообщение в ленту
        setMessages((prev) => {
          if (
            msg.clientMessageId &&
            prev.some((m) => m.id === msg.clientMessageId)
          ) {
            return prev.map((m) =>
              m.id === msg.clientMessageId ? { ...msg, status: "sent" } : m,
            );
          }
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, { ...msg, status: "sent" }];
        });

        if (msg.senderId !== myId) {
          socket.emit("chat:read", { chatId: msg.chatId });
        }
      },
    );

    socket.on(
      "chat:read_receipt",
      (data: { chatId: string; userId: string; lastReadAt: string }) => {
        setChats((prev) =>
          prev.map((c) =>
            c.id === data.chatId
              ? {
                  ...c,
                  members: c.members.map((m) =>
                    m.userId === data.userId
                      ? { ...m, lastReadAt: data.lastReadAt }
                      : m,
                  ),
                }
              : c,
          ),
        );
      },
    );

    socket.on(
      "chat:typing",
      (data: {
        chatId: string;
        userId: string;
        displayName: string;
        isTyping: boolean;
      }) => {
        if (
          data.chatId === activeChatIdRef.current &&
          data.userId !== profileIdRef.current
        ) {
          if (typingTimeoutRef.current)
            window.clearTimeout(typingTimeoutRef.current);
          if (data.isTyping) {
            setTypingUser(data.displayName);
            typingTimeoutRef.current = window.setTimeout(
              () => setTypingUser(null),
              4000,
            );
          } else {
            setTypingUser(null);
          }
        }
      },
    );

    socketRef.current = socket;

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [enabled, profileId, apiUrl, setChats, setMessages]);

  const emitSendMessage = useCallback(
    (payload: {
      chatId: string;
      clientMessageId: string;
      ciphertext: string;
      iv: string;
    }) => {
      socketRef.current?.emit("message:send", payload);
    },
    [],
  );

  const emitTyping = useCallback((chatId: string, isTyping: boolean) => {
    socketRef.current?.emit("chat:typing", { chatId, isTyping });
  }, []);

  const emitJoinAndRead = useCallback((chatId: string) => {
    socketRef.current?.emit("chat:join", { chatId });
    socketRef.current?.emit("chat:read", { chatId });
  }, []);

  return {
    typingUser,
    onlineUserIds,
    emitSendMessage,
    emitTyping,
    emitJoinAndRead,
  };
}
