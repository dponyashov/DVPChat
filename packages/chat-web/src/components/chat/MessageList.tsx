import React, { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ChatCryptoService } from "@chat/core";
import { ChatApiClient } from "../../services/api.client";
import { type ChatItem, type UserProfile } from "../../types/chat.types";
import {
  MessageBubble,
  type ForwardData,
  type RawMessage,
} from "../MessageBubble";
import { type EditTarget, type ReplyTarget } from "../MessageInput";
import { formatDateDivider, isSameCalendarDay } from "./date.utils";

interface MessageListProps {
  activeChat: ChatItem;
  profile: UserProfile;
  messages: RawMessage[];
  chatAesKey: CryptoKey;
  firstUnreadId: string | null;
  highlightedMessageId: string | null;
  hasMoreOlder: boolean;
  hasMoreNewer: boolean;
  canPinMessages: boolean;
  isGroupAdmin: boolean;
  cryptoService: ChatCryptoService;
  apiClient: ChatApiClient;
  onLoadOlder: () => void;
  onLoadNewer: () => void;
  onPinMessage: (messageId: string) => void;
  onReply: (target: ReplyTarget) => void;
  onEdit: (target: EditTarget) => void;
  onDelete: (messageId: string) => void;
  onToggleReaction: (messageId: string, emoji: string) => void;
  onForward: (data: ForwardData) => void;
}

export const MessageList: React.FC<MessageListProps> = ({
  activeChat,
  profile,
  messages,
  chatAesKey,
  firstUnreadId,
  highlightedMessageId,
  hasMoreOlder,
  hasMoreNewer,
  canPinMessages,
  isGroupAdmin,
  cryptoService,
  apiClient,
  onLoadOlder,
  onLoadNewer,
  onPinMessage,
  onReply,
  onEdit,
  onDelete,
  onToggleReaction,
  onForward,
}) => {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const firstUnreadRef = useRef<HTMLDivElement>(null);
  const scrolledChatRef = useRef<string | null>(null);

  useEffect(() => {
    scrolledChatRef.current = null;
  }, [activeChat.id]);

  // Автопрокрутка к первому непрочитанному при открытии чата
  useEffect(() => {
    const el = containerRef.current;
    if (!el || messages.length === 0) return;

    if (scrolledChatRef.current !== activeChat.id) {
      scrolledChatRef.current = activeChat.id;
      if (firstUnreadId && firstUnreadRef.current) {
        requestAnimationFrame(() => {
          firstUnreadRef.current?.scrollIntoView({
            behavior: "auto",
            block: "center",
          });
        });
      } else {
        el.scrollTop = 0;
      }
    }
  }, [activeChat.id, messages.length, firstUnreadId]);

  // Плавная прокрутка при переходе к закреплённому сообщению
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !highlightedMessageId) return;

    requestAnimationFrame(() => {
      const targetEl = el.querySelector(
        `[data-msg-id="${highlightedMessageId}"]`,
      );
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    });
  }, [highlightedMessageId, messages]);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;

    const scrolledFromBottom = Math.abs(el.scrollTop);
    const distanceToTop =
      el.scrollHeight - el.clientHeight - scrolledFromBottom;

    if (distanceToTop < 80 && hasMoreOlder) onLoadOlder();
    if (scrolledFromBottom < 80 && hasMoreNewer) onLoadNewer();
  };

  const reversed = [...messages].reverse();

  return (
    <div
      className="ec-messages-area"
      ref={containerRef}
      onScroll={handleScroll}
    >
      {reversed.map((msg, idx) => {
        const prevChronological = reversed[idx + 1];
        const showDateDivider =
          !prevChronological ||
          !isSameCalendarDay(msg.createdAt, prevChronological.createdAt);

        const msgTime = new Date(msg.createdAt).getTime();
        const isRead = activeChat.members.some(
          (m) =>
            m.userId !== profile.id &&
            m.lastReadAt &&
            new Date(m.lastReadAt).getTime() >= msgTime,
        );
        const isFirstUnread = msg.id === firstUnreadId;
        const isHighlighted = msg.id === highlightedMessageId;
        const isPinned = activeChat.pinnedMessageId === msg.id;

        return (
          <React.Fragment key={msg.id}>
            <div
              data-msg-id={msg.id}
              className={
                isHighlighted ? "ec-msg-highlight-wrap highlighted" : undefined
              }
            >
              <MessageBubble
                message={msg}
                currentUserId={profile.id}
                isOwn={msg.senderId === profile.id}
                canPin={canPinMessages}
                isPinned={isPinned}
                canDelete={msg.senderId === profile.id || isGroupAdmin}
                isRead={isRead}
                chatAesKey={chatAesKey}
                cryptoService={cryptoService}
                apiClient={apiClient}
                onPin={() => onPinMessage(msg.id)}
                onReply={onReply}
                onEdit={onEdit}
                onDelete={onDelete}
                onToggleReaction={onToggleReaction}
                onForward={onForward}
              />
            </div>

            {isFirstUnread && (
              <div ref={firstUnreadRef} className="ec-unread-divider">
                <span>
                  {t("messages.unreadDivider", "Непрочитанные сообщения")}
                </span>
              </div>
            )}

            {showDateDivider && (
              <div className="ec-date-divider">
                <span>
                  {formatDateDivider(msg.createdAt, profile.language || "ru")}
                </span>
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};
