import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ShieldCheck, Users } from "lucide-react";
import { type TokenProvider } from "./services/api.client";
import { useChatEngine } from "./hooks/useChatEngine";
import { PinLockScreen } from "./components/PinLockScreen";
import { ChatSidebar } from "./components/ChatSidebar";
import { NewChatModal } from "./components/NewChatModal";
import { GroupSettingsModal } from "./components/GroupSettingsModal";
import { MessageBubble } from "./components/MessageBubble";
import { MessageInput } from "./components/MessageInput";

interface ChatAppProps {
  apiUrl: string;
  getAccessToken: TokenProvider;
}

export const ChatApp: React.FC<ChatAppProps> = ({ apiUrl, getAccessToken }) => {
  const { t } = useTranslation();
  const engine = useChatEngine(apiUrl, getAccessToken);
  const [showNewChat, setShowNewChat] = useState(false);
  const [showGroupSettings, setShowGroupSettings] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [engine.messages]);

  if (engine.loading) {
    return <div style={{ padding: 24 }}>{t("common.loading")}</div>;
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
  const chatTitle =
    activeChat?.type === "GROUP"
      ? activeChat.title
      : activeChat?.members.find((m) => m.userId !== profile.id)?.user
          .displayName;

  return (
    <div
      style={{
        display: "flex",
        height: "100%",
        minHeight: "550px",
        border: "1px solid #e5e7eb",
        borderRadius: 12,
        overflow: "hidden",
        fontFamily: "system-ui, sans-serif",
      }}
    >
      <ChatSidebar
        profile={profile}
        chats={engine.chats}
        activeChatId={activeChat?.id || null}
        onSelectChat={engine.setActiveChatId}
        onOpenNewChat={() => setShowNewChat(true)}
        onChangeLanguage={engine.changeLanguage}
        onLockChat={engine.lockChat}
      />

      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          background: "#ffffff",
        }}
      >
        {activeChat && activeChatKey ? (
          <>
            {/* Шапка чата */}
            <div
              style={{
                padding: "12px 16px",
                borderBottom: "1px solid #e5e7eb",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div>
                <strong>{chatTitle}</strong>
                {activeChat.type === "GROUP" && myMembership && (
                  <span
                    style={{
                      marginLeft: 8,
                      fontSize: 12,
                      padding: "2px 6px",
                      background: "#f3f4f6",
                      borderRadius: 4,
                    }}
                  >
                    {t(`groupRoles.${myMembership.role}`)}
                  </span>
                )}
                {engine.typingUser && (
                  <span
                    style={{ marginLeft: 10, fontSize: 12, color: "#2563eb" }}
                  >
                    {engine.typingUser} {t("common.typing")}
                  </span>
                )}
              </div>

              {/* Правая часть шапки: E2EE + кнопка участников для групп */}
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 12,
                    color: "#059669",
                  }}
                >
                  <ShieldCheck size={16} />
                  <span>E2EE</span>
                </div>

                {activeChat.type === "GROUP" && (
                  <button
                    type="button"
                    onClick={() => setShowGroupSettings(true)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "4px 10px",
                      background: "#f3f4f6",
                      border: "1px solid #d1d5db",
                      borderRadius: 6,
                      cursor: "pointer",
                      fontSize: 13,
                    }}
                  >
                    <Users size={16} />
                    <span>{activeChat.members.length}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Лента сообщений */}
            <div style={{ flex: 1, padding: 16, overflowY: "auto" }}>
              {engine.messages.map((msg) => (
                <MessageBubble
                  key={msg.id}
                  message={msg}
                  isOwn={msg.senderId === profile.id}
                  chatAesKey={activeChatKey}
                  cryptoService={engine.cryptoService}
                  apiClient={engine.apiClient}
                />
              ))}
              <div ref={messagesEndRef} />
            </div>

            {/* Поле ввода */}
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
          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#9ca3af",
            }}
          >
            {t("chats.noMessages")}
          </div>
        )}
      </div>

      {showNewChat && (
        <NewChatModal
          onClose={() => setShowNewChat(false)}
          onSearch={engine.searchUsers}
          onCreate={engine.createChat}
        />
      )}

      {showGroupSettings && activeChat && activeChat.type === "GROUP" && (
        <GroupSettingsModal
          chat={activeChat}
          currentUserId={profile.id}
          onClose={() => setShowGroupSettings(false)}
          onSearchUsers={engine.searchUsers}
          onAddMember={engine.addGroupMember}
          onChangeRole={engine.changeMemberRole}
          onRemoveMember={engine.removeGroupMember}
        />
      )}
    </div>
  );
};
