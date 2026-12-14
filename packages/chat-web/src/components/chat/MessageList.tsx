import React, { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown } from "lucide-react";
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
  onJumpToBottom: () => Promise<void>;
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
  onJumpToBottom,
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

  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [unreadBelowViewport, setUnreadBelowViewport] = useState(false);

  const updateScrollButtonState = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;

    const scrolledFromBottom = Math.abs(el.scrollTop);
    const isAwayFromBottom = scrolledFromBottom > 120 || hasMoreNewer;

    let isUnreadBelow = false;
    if (firstUnreadId && firstUnreadRef.current) {
      const containerRect = el.getBoundingClientRect();
      const unreadRect = firstUnreadRef.current.getBoundingClientRect();
      isUnreadBelow = unreadRect.top > containerRect.bottom - 20;
    }

    setUnreadBelowViewport(isUnreadBelow);
    setShowScrollBtn(isAwayFromBottom || isUnreadBelow);
  }, [firstUnreadId, hasMoreNewer]);

  useEffect(() => {
    scrolledChatRef.current = null;
    setShowScrollBtn(false);
    setUnreadBelowViewport(false);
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
          updateScrollButtonState();
        });
      } else {
        el.scrollTop = 0;
        updateScrollButtonState();
      }
    } else {
      requestAnimationFrame(updateScrollButtonState);
    }
  }, [activeChat.id, messages.length, firstUnreadId, updateScrollButtonState]);

  // Плавная прокрутка при переходе к закреплённому сообщению (с доводкой после расшифровки)
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !highlightedMessageId) return;

    const scrollToTarget = (behavior: ScrollBehavior) => {
      const targetEl = el.querySelector(
        `[data-msg-id="${highlightedMessageId}"]`,
      );
      if (targetEl) {
        targetEl.scrollIntoView({ behavior, block: "center" });
        updateScrollButtonState();
      }
    };

    const rafId = requestAnimationFrame(() => scrollToTarget("smooth"));
    const timerId = window.setTimeout(() => scrollToTarget("smooth"), 280);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [highlightedMessageId, messages, updateScrollButtonState]);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;

    const scrolledFromBottom = Math.abs(el.scrollTop);
    const distanceToTop =
      el.scrollHeight - el.clientHeight - scrolledFromBottom;

    if (distanceToTop < 80 && hasMoreOlder) onLoadOlder();
    if (scrolledFromBottom < 80 && hasMoreNewer) onLoadNewer();

    updateScrollButtonState();
  };

  const handleFloatingButtonClick = async () => {
    const el = containerRef.current;
    if (!el) return;

    if (unreadBelowViewport && firstUnreadRef.current) {
      firstUnreadRef.current.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
      window.setTimeout(updateScrollButtonState, 350);
      return;
    }

    await onJumpToBottom();
    requestAnimationFrame(() => {
      if (containerRef.current) {
        containerRef.current.scrollTop = 0;
      }
      setUnreadBelowViewport(false);
      setShowScrollBtn(false);
    });
  };

  const reversed = [...messages].reverse();

  return (
    <div className="ec-messages-wrapper">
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
                  isHighlighted
                    ? "ec-msg-highlight-wrap highlighted"
                    : undefined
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

      {showScrollBtn && (
        <button
          type="button"
          className="ec-scroll-bottom-btn"
          title={
            unreadBelowViewport
              ? t("messages.jumpToUnread", "К непрочитанным сообщениям")
              : t("messages.scrollToBottom", "В конец переписки")
          }
          onClick={handleFloatingButtonClick}
        >
          {(activeChat.unreadCount || 0) > 0 && (
            <span className="ec-scroll-bottom-badge">
              {activeChat.unreadCount! > 99 ? "99+" : activeChat.unreadCount}
            </span>
          )}
          <ArrowDown size={18} />
        </button>
      )}
    </div>
  );
};
