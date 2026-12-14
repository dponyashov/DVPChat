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
import { ConfirmModalHost } from "./components/ConfirmModalHost";
import { PinnedMessageBanner } from "./components/chat/PinnedMessageBanner";
import { MessageList } from "./components/chat/MessageList";
import {
  type ForwardData,
  type ForwardedPayload,
} from "./components/MessageBubble";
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
  const [pendingForward, setPendingForward] = useState<{
    chatId: string;
    payload: ForwardedPayload;
  } | null>(null);

  const appRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    setReplyTo(null);
    setEditTarget(null);
  }, [engine.activeChat?.id]);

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

  const activeForwardTarget =
    pendingForward && activeChat?.id === pendingForward.chatId
      ? pendingForward.payload
      : null;

  const myMembership = activeChat?.members.find((m) => m.userId === profile.id);
  const isGroupAdmin =
    activeChat?.type === "GROUP" &&
    (myMembership?.role === "OWNER" || myMembership?.role === "ADMIN");
  const canPinMessages =
    activeChat?.type === "PRIVATE" || Boolean(isGroupAdmin);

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
        pinnedChatIds={engine.pinnedChatIds}
        onlineUserIds={engine.onlineUserIds}
        apiClient={engine.apiClient}
        onSelectChat={engine.setActiveChatId}
        onTogglePinChat={engine.togglePinChat}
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

            <PinnedMessageBanner
              pinnedMessage={activeChat.pinnedMessage}
              chatAesKey={effectiveChatKey}
              cryptoService={engine.cryptoService}
              canUnpin={canPinMessages}
              onJumpToMessage={engine.jumpToMessage}
              onUnpin={() => {
                if (activeChat.pinnedMessageId) {
                  engine.togglePinMessage(activeChat.pinnedMessageId);
                }
              }}
            />

            <MessageList
              activeChat={activeChat}
              profile={profile}
              messages={engine.messages}
              chatAesKey={effectiveChatKey}
              firstUnreadId={engine.firstUnreadId}
              highlightedMessageId={engine.highlightedMessageId}
              hasMoreOlder={engine.hasMoreOlder}
              hasMoreNewer={engine.hasMoreNewer}
              canPinMessages={canPinMessages}
              isGroupAdmin={Boolean(isGroupAdmin)}
              cryptoService={engine.cryptoService}
              apiClient={engine.apiClient}
              onLoadOlder={engine.loadOlderMessages}
              onLoadNewer={engine.loadNewerMessages}
              onJumpToBottom={engine.jumpToBottom}
              onPinMessage={engine.togglePinMessage}
              onReply={(target) => {
                setEditTarget(null);
                setPendingForward(null);
                setReplyTo(target);
              }}
              onEdit={(target) => {
                setReplyTo(null);
                setPendingForward(null);
                setEditTarget(target);
              }}
              onDelete={engine.deleteMessage}
              onToggleReaction={engine.toggleReaction}
              onForward={setForwardData}
            />

            <MessageInput
              chatId={activeChat.id}
              chatAesKey={effectiveChatKey}
              isReadOnly={myMembership?.role === "READONLY"}
              cryptoService={engine.cryptoService}
              apiClient={engine.apiClient}
              replyTo={replyTo}
              onCancelReply={() => setReplyTo(null)}
              forwardTarget={activeForwardTarget}
              onCancelForward={() => setPendingForward(null)}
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
          onSelectTargetChat={(targetChatId, payload) => {
            setReplyTo(null);
            setEditTarget(null);
            setPendingForward({ chatId: targetChatId, payload });
            engine.setActiveChatId(targetChatId);
          }}
        />
      )}

      <ImageLightboxHost />
      <ConfirmModalHost />
    </div>
  );
};
