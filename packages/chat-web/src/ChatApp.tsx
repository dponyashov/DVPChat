import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { type TokenProvider } from "./services/api.client";
import { useChatEngine } from "./hooks/useChatEngine";
import { PinLockScreen } from "./components/PinLockScreen";
import { ChatSidebar } from "./components/ChatSidebar";
import { ChatHeader } from "./components/ChatHeader";
import { NewChatModal } from "./components/NewChatModal";
import { GroupSettingsModal } from "./components/GroupSettingsModal";
import { MessageBubble } from "./components/MessageBubble";
import { MessageInput } from "./components/MessageInput";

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
  const messagesContainerRef = useRef<HTMLDivElement>(null);

  // Прокручиваем в самый низ (для column-reverse низ — это scrollTop = 0) только при смене чата или отправке своего сообщения
  useEffect(() => {
    const el = messagesContainerRef.current;
    if (el) {
      el.scrollTop = 0;
    }
  }, [engine.activeChat?.id, engine.messages.length]);

  if (engine.loading) {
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
  const myMembership = activeChat?.members.find((m) => m.userId === profile.id);
  const peerId =
    activeChat?.type === "PRIVATE"
      ? activeChat.members.find((m) => m.userId !== profile.id)?.userId
      : undefined;
  const isPeerOnline = peerId ? engine.onlineUserIds.has(peerId) : false;

  return (
    <div className="ec-app">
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
        {activeChat && activeChatKey ? (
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
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  marginTop: "auto",
                }}
              >
                {engine.messages.map((msg) => {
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
                      isOwn={msg.senderId === profile.id}
                      isRead={isRead}
                      chatAesKey={activeChatKey}
                      cryptoService={engine.cryptoService}
                      apiClient={engine.apiClient}
                    />
                  );
                })}
              </div>
            </div>

            <MessageInput
              chatId={activeChat.id}
              chatAesKey={activeChatKey}
              isReadOnly={myMembership?.role === "READONLY"}
              cryptoService={engine.cryptoService}
              apiClient={engine.apiClient}
              onSendEncrypted={engine.sendMessage}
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
    </div>
  );
};
