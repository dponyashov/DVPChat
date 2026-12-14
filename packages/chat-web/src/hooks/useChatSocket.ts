import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { type TokenProvider } from "../services/api.client";
import {
  type MessageReactionItem,
  type RawMessage,
} from "../components/MessageBubble";
import { type ChatItem } from "../types/chat.types";
import {
  isChatMuted,
  showBrowserNotification,
} from "../services/notification.service";

interface UseChatSocketParams {
  apiUrl: string;
  getAccessToken: TokenProvider;
  enabled: boolean;
  profileId?: string;
  activeChatId: string | null;
  setChats: React.Dispatch<React.SetStateAction<ChatItem[]>>;
  setMessages: React.Dispatch<React.SetStateAction<RawMessage[]>>;
  onChatDeleted?: (chatId: string) => void;
}

export function useChatSocket({
  apiUrl,
  getAccessToken,
  enabled,
  profileId,
  activeChatId,
  setChats,
  setMessages,
  onChatDeleted,
}: UseChatSocketParams) {
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());

  const socketRef = useRef<Socket | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);
  const activeChatIdRef = useRef<string | null>(activeChatId);
  const profileIdRef = useRef<string | undefined>(profileId);
  const getAccessTokenRef = useRef<TokenProvider>(getAccessToken);
  const processedMsgIdsRef = useRef<Set<string>>(new Set());

  const onChatDeletedRef = useRef(onChatDeleted);
  useEffect(() => {
    onChatDeletedRef.current = onChatDeleted;
  }, [onChatDeleted]);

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

    socket.on("chat:added", (newChat: ChatItem) => {
      if (!newChat?.id) return;

      setChats((prev) => {
        // Если чат уже есть в списке (например, у его создателя) — не дублируем и не шлём уведомление
        if (prev.some((c) => c.id === newChat.id)) {
          return prev;
        }
        if (!isChatMuted(newChat.id)) {
          showBrowserNotification(
            "Новая беседа",
            newChat.title || "Вас добавили в чат",
          );
        }
        return [newChat, ...prev];
      });

      socket.emit("chat:join", { chatId: newChat.id });
    });

    socket.on(
      "message:new",
      (msg: RawMessage & { clientMessageId?: string }) => {
        if (processedMsgIdsRef.current.has(msg.id)) return;
        processedMsgIdsRef.current.add(msg.id);

        const currentChatId = activeChatIdRef.current;
        const myId = profileIdRef.current;

        if (
          msg.senderId !== myId &&
          !isChatMuted(msg.chatId) &&
          (msg.chatId !== currentChatId || document.hidden)
        ) {
          showBrowserNotification(
            msg.sender.displayName,
            "Новое зашифрованное сообщение",
          );
        }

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

    socket.on("message:updated", (updated: RawMessage) => {
      if (updated.chatId !== activeChatIdRef.current) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === updated.id ? { ...updated, status: "sent" } : m,
        ),
      );
    });

    socket.on("message:deleted", (data: { id: string; chatId: string }) => {
      if (data.chatId !== activeChatIdRef.current) return;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === data.id
            ? { ...m, isDeleted: true, ciphertext: "", iv: "" }
            : m,
        ),
      );
    });

    socket.on(
      "message:reactions",
      (data: {
        messageId: string;
        chatId: string;
        reactions: MessageReactionItem[];
      }) => {
        if (data.chatId !== activeChatIdRef.current) return;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === data.messageId ? { ...m, reactions: data.reactions } : m,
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
          data.chatId !== activeChatIdRef.current ||
          data.userId === profileIdRef.current
        ) {
          return;
        }
        if (data.isTyping) {
          setTypingUser(data.displayName);
          if (typingTimeoutRef.current) {
            window.clearTimeout(typingTimeoutRef.current);
          }
          typingTimeoutRef.current = window.setTimeout(() => {
            setTypingUser(null);
          }, 3000);
        } else {
          setTypingUser(null);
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

    socket.on("chat:deleted", (data: { chatId: string }) => {
      if (!data?.chatId) return;
      setChats((prev) => prev.filter((c) => c.id !== data.chatId));
      if (activeChatIdRef.current === data.chatId) {
        setMessages([]);
        onChatDeletedRef.current?.(data.chatId);
      }
    });

    socket.on(
      "chat:pin_changed",
      (data: { chatId: string; pinnedAt: string | null }) => {
        const myId = profileIdRef.current;
        setChats((prev) =>
          prev.map((c) =>
            c.id === data.chatId
              ? {
                  ...c,
                  pinnedAt: data.pinnedAt,
                  members: c.members.map((m) =>
                    m.userId === myId ? { ...m, pinnedAt: data.pinnedAt } : m,
                  ),
                }
              : c,
          ),
        );
      },
    );

    socket.on(
      "chat:pinned_message",
      (data: { chatId: string; pinnedMessage: RawMessage | null }) => {
        setChats((prev) =>
          prev.map((c) =>
            c.id === data.chatId
              ? {
                  ...c,
                  pinnedMessageId: data.pinnedMessage?.id || null,
                  pinnedMessage: data.pinnedMessage,
                }
              : c,
          ),
        );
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

  const emitEditMessage = useCallback(
    (payload: { messageId: string; ciphertext: string; iv: string }) => {
      socketRef.current?.emit("message:edit", payload);
    },
    [],
  );

  const emitDeleteMessage = useCallback((messageId: string) => {
    socketRef.current?.emit("message:delete", { messageId });
  }, []);

  const emitToggleReaction = useCallback((messageId: string, emoji: string) => {
    socketRef.current?.emit("message:react", { messageId, emoji });
  }, []);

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
    emitEditMessage,
    emitDeleteMessage,
    emitToggleReaction,
    emitTyping,
    emitJoinAndRead,
  };
}
