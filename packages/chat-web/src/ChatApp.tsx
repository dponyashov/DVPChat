import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type TokenProvider } from "./services/api.client";
import { useChatEngine } from "./hooks/useChatEngine";
import { PinLockScreen } from "./components/PinLockScreen";
import { ChatSidebar } from "./components/ChatSidebar";
import { ChatHeader } from "./components/ChatHeader";
import { NewChatModal } from "./components/NewChatModal";
import { GroupSettingsModal } from "./components/GroupSettingsModal";
import { ForwardModal } from "./components/ForwardModal";
import { ImageLightboxHost } from "./components/ImageLightboxModal";
import { MessageBubble, type ForwardData } from "./components/MessageBubble";
import {
  MessageInput,
  type EditTarget,
  type ReplyTarget,
} from "./components/MessageInput";

interface ChatAppProps {
  apiUrl: string;
  getAccessToken: TokenProvider;
  onLogout?: () => void;
}

export const ChatApp: React.FC<ChatAppProps> = ({
  apiUrl,
  getAccessToken,
  onLogout,
}) => {
  const { t } = useTranslation();
  const engine = useChatEngine(apiUrl, getAccessToken);
  const [showNewChat, setShowNewChat] = useState(false);
  const [showGroupSettings, setShowGroupSettings] = useState(false);
  const [replyTo, setReplyTo] = useState<ReplyTarget | null>(null);
  const [editTarget, setEditTarget] = useState<EditTarget | null>(null);
  const [forwardData, setForwardData] = useState<ForwardData | null>(null);

  const appRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const firstUnreadRef = useRef<HTMLDivElement>(null);
  const scrolledToUnreadChatRef = useRef<string | null>(null);
  const lastValidChatKeyRef = useRef<{
    chatId: string;
    key: CryptoKey;
  } | null>(null);

  useEffect(() => {
    const savedFontSize = localStorage.getItem("ec_font_size");
    if (savedFontSize && appRef.current) {
      appRef.current.style.setProperty("--ec-msg-font-size", savedFontSize);
    }
  }, [engine.unlockedKeys]);

  // Сбрасываем состояния при смене чата
  useEffect(() => {
    setReplyTo(null);
    setEditTarget(null);
    scrolledToUnreadChatRef.current = null;
  }, [engine.activeChat?.id]);

  // При открытии чата переходим на первое непрочитанное (если есть) или в самый низ
  useEffect(() => {
    const chatId = engine.activeChat?.id;
    const el = messagesContainerRef.current;
    if (!chatId || !el || engine.messages.length === 0) return;

    if (scrolledToUnreadChatRef.current !== chatId) {
      scrolledToUnreadChatRef.current = chatId;
      if (engine.firstUnreadId && firstUnreadRef.current) {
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
  }, [engine.activeChat?.id, engine.messages.length, engine.firstUnreadId]);

  const handleMessagesScroll = () => {
    const el = messagesContainerRef.current;
    if (!el) return;

    // В column-reverse scrollTop = 0 в самом низу, и уходит в минус при прокрутке вверх
    const scrolledFromBottom = Math.abs(el.scrollTop);
    const distanceToTop =
      el.scrollHeight - el.clientHeight - scrolledFromBottom;

    if (distanceToTop < 80 && engine.hasMoreOlder) {
      engine.loadOlderMessages();
    }
    if (scrolledFromBottom < 80 && engine.hasMoreNewer) {
      engine.loadNewerMessages();
    }
  };
  if (engine.loading && !engine.profile) {
    return <div className="ec-loading">{t("common.loading")}</div>;
  }

  if (!engine.unlockedKeys && engine.profile) {
    return (
      <PinLockScreen
        isFirstSetup={!engine.profile.encryptedPrivateKey}
        onSubmitPin={engine.submitPin}
      />
    );
  }

  if (!engine.profile) return null;

  const { activeChat, activeChatKey, profile } = engine;

  if (activeChat && activeChatKey) {
    lastValidChatKeyRef.current = {
      chatId: activeChat.id,
      key: activeChatKey,
    };
  } else if (!activeChat) {
    lastValidChatKeyRef.current = null;
  }

  const effectiveChatKey =
    activeChatKey ||
    (activeChat && lastValidChatKeyRef.current?.chatId === activeChat.id
      ? lastValidChatKeyRef.current.key
      : null);

  const myMembership = activeChat?.members.find((m) => m.userId === profile.id);
  const isGroupAdmin =
    activeChat?.type === "GROUP" &&
    (myMembership?.role === "OWNER" || myMembership?.role === "ADMIN");

  const peerId =
    activeChat?.type === "PRIVATE"
      ? activeChat.members.find((m) => m.userId !== profile.id)?.userId
      : undefined;
  const isPeerOnline = peerId ? engine.onlineUserIds.has(peerId) : false;

  return (
    <div className="ec-app" ref={appRef}>
      <ChatSidebar
        profile={profile}
        chats={engine.chats}
        activeChatId={activeChat?.id || null}
        onlineUserIds={engine.onlineUserIds}
        apiClient={engine.apiClient}
        onSelectChat={engine.setActiveChatId}
        onOpenNewChat={() => setShowNewChat(true)}
        onUpdateProfile={engine.updateProfile}
        onUploadAvatar={engine.uploadAvatar}
        onClearAvatar={engine.clearAvatar}
        onLockChat={engine.lockChat}
        onLogout={onLogout}
      />

      <div className="ec-main">
        {activeChat && effectiveChatKey ? (
          <>
            <ChatHeader
              chat={activeChat}
              currentUserId={profile.id}
              typingUser={engine.typingUser}
              isPeerOnline={isPeerOnline}
              apiClient={engine.apiClient}
              onOpenGroupSettings={() => setShowGroupSettings(true)}
            />

            <div
              className="ec-messages-area"
              ref={messagesContainerRef}
              onScroll={handleMessagesScroll}
            >
              {[...engine.messages].reverse().map((msg) => {
                const msgTime = new Date(msg.createdAt).getTime();
                const isRead = activeChat.members.some(
                  (m) =>
                    m.userId !== profile.id &&
                    m.lastReadAt &&
                    new Date(m.lastReadAt).getTime() >= msgTime,
                );
                const isFirstUnread = msg.id === engine.firstUnreadId;

                return (
                  <React.Fragment key={msg.id}>
                    <MessageBubble
                      message={msg}
                      currentUserId={profile.id}
                      isOwn={msg.senderId === profile.id}
                      canDelete={msg.senderId === profile.id || isGroupAdmin}
                      isRead={isRead}
                      chatAesKey={effectiveChatKey}
                      cryptoService={engine.cryptoService}
                      apiClient={engine.apiClient}
                      onReply={(target) => {
                        setEditTarget(null);
                        setReplyTo(target);
                      }}
                      onEdit={(target) => {
                        setReplyTo(null);
                        setEditTarget(target);
                      }}
                      onDelete={engine.deleteMessage}
                      onToggleReaction={engine.toggleReaction}
                      onForward={setForwardData}
                    />
                    {isFirstUnread && (
                      <div ref={firstUnreadRef} className="ec-unread-divider">
                        <span>
                          {t(
                            "messages.unreadDivider",
                            "Непрочитанные сообщения",
                          )}
                        </span>
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>

            <MessageInput
              chatId={activeChat.id}
              chatAesKey={effectiveChatKey}
              isReadOnly={myMembership?.role === "READONLY"}
              cryptoService={engine.cryptoService}
              apiClient={engine.apiClient}
              replyTo={replyTo}
              onCancelReply={() => setReplyTo(null)}
              editTarget={editTarget}
              onCancelEdit={() => setEditTarget(null)}
              onSendEncrypted={engine.sendMessage}
              onEditEncrypted={engine.editMessage}
              onTyping={engine.sendTyping}
            />
          </>
        ) : (
          <div className="ec-empty-chat">{t("chats.noMessages")}</div>
        )}
      </div>

      {showNewChat && (
        <NewChatModal
          apiClient={engine.apiClient}
          onClose={() => setShowNewChat(false)}
          onSearch={engine.searchUsers}
          onCreate={engine.createChat}
        />
      )}

      {showGroupSettings && activeChat && activeChat.type === "GROUP" && (
        <GroupSettingsModal
          chat={activeChat}
          currentUserId={profile.id}
          apiClient={engine.apiClient}
          onClose={() => setShowGroupSettings(false)}
          onSearchUsers={engine.searchUsers}
          onAddMember={engine.addGroupMember}
          onChangeRole={engine.changeMemberRole}
          onRemoveMember={engine.removeGroupMember}
          onUploadGroupAvatar={engine.uploadGroupAvatar}
          onUpdateGroupInfo={engine.updateGroupInfo}
          onDeleteGroup={engine.deleteGroup}
        />
      )}

      {forwardData && (
        <ForwardModal
          chats={engine.chats}
          currentUserId={profile.id}
          forwardData={forwardData}
          onClose={() => setForwardData(null)}
          onConfirmForward={(targetChat, data, includeAuthor) =>
            engine.forwardMessage(
              targetChat,
              { text: data.text, attachment: data.attachment },
              includeAuthor ? data.originalAuthorName : undefined,
            )
          }
        />
      )}

      <ImageLightboxHost />
    </div>
  );
};
