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

  // Сбрасываем режим ответа/редактирования при смене беседы
  useEffect(() => {
    setReplyTo(null);
    setEditTarget(null);
    const el = messagesContainerRef.current;
    if (el) el.scrollTop = 0;
  }, [engine.activeChat?.id]);

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (el) el.scrollTop = 0;
  }, [engine.messages.length]);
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

            <div className="ec-messages-area" ref={messagesContainerRef}>
              {[...engine.messages].reverse().map((msg) => {
                const msgTime = new Date(msg.createdAt).getTime();
                const isRead = activeChat.members.some(
                  (m) =>
                    m.userId !== profile.id &&
                    m.lastReadAt &&
                    new Date(m.lastReadAt).getTime() >= msgTime,
                );

                return (
                  <MessageBubble
                    key={msg.id}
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
    </div>
  );
};
