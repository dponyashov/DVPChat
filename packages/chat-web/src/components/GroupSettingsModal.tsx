import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { LogOut, Trash2, UserPlus, X } from "lucide-react";
import type { ChatItem, SearchUserResult } from "../types/chat.types";

interface GroupSettingsModalProps {
  chat: ChatItem;
  currentUserId: string;
  onClose: () => void;
  onSearchUsers: (query: string) => Promise<SearchUserResult[]>;
  onAddMember: (chatId: string, user: SearchUserResult) => Promise<void>;
  onChangeRole: (
    chatId: string,
    targetUserId: string,
    role: "ADMIN" | "MEMBER" | "READONLY",
  ) => Promise<void>;
  onRemoveMember: (chatId: string, targetUserId: string) => Promise<void>;
}

export const GroupSettingsModal: React.FC<GroupSettingsModalProps> = ({
  chat,
  currentUserId,
  onClose,
  onSearchUsers,
  onAddMember,
  onChangeRole,
  onRemoveMember,
}) => {
  const { t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchUserResult[]>([]);
  const [busy, setBusy] = useState(false);

  const myMember = chat.members.find((m) => m.userId === currentUserId);
  const isOwner = myMember?.role === "OWNER";
  const canManageMembers = isOwner || myMember?.role === "ADMIN";

  const handleSearch = async (val: string) => {
    setSearchQuery(val);
    if (val.trim().length < 2) {
      setSearchResults([]);
      return;
    }
    const users = await onSearchUsers(val);
    // Исключаем тех, кто уже состоит в группе
    const existingIds = new Set(chat.members.map((m) => m.userId));
    setSearchResults(users.filter((u) => !existingIds.has(u.id)));
  };

  const handleAdd = async (user: SearchUserResult) => {
    setBusy(true);
    try {
      await onAddMember(chat.id, user);
      setSearchQuery("");
      setSearchResults([]);
    } finally {
      setBusy(false);
    }
  };

  const handleLeave = async () => {
    setBusy(true);
    try {
      await onRemoveMember(chat.id, currentUserId);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 60,
      }}
    >
      <div
        style={{
          background: "#fff",
          padding: 20,
          borderRadius: 12,
          width: 440,
          maxHeight: "85vh",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Заголовок */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 14,
          }}
        >
          <h3 style={{ margin: 0 }}>{chat.title}</h3>
          <button
            onClick={onClose}
            style={{ background: "none", border: "none", cursor: "pointer" }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Добавление нового участника (только для OWNER и ADMIN) */}
        {canManageMembers && (
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
              {t("groupRoles.addMember")}
            </div>
            <input
              type="text"
              value={searchQuery}
              disabled={busy}
              onChange={(e) => handleSearch(e.target.value)}
              placeholder={t("common.search")}
              style={{
                width: "100%",
                padding: 8,
                borderRadius: 6,
                border: "1px solid #d1d5db",
              }}
            />
            {searchResults.length > 0 && (
              <div
                style={{
                  border: "1px solid #e5e7eb",
                  borderRadius: 6,
                  marginTop: 4,
                  maxHeight: 120,
                  overflowY: "auto",
                }}
              >
                {searchResults.map((u) => (
                  <div
                    key={u.id}
                    onClick={() => handleAdd(u)}
                    style={{
                      padding: "8px 10px",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      cursor: "pointer",
                      borderBottom: "1px solid #f3f4f6",
                    }}
                  >
                    <span>{u.displayName}</span>
                    <UserPlus size={16} color="#2563eb" />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Список текущих участников и управление ролями */}
        <div style={{ flex: 1, overflowY: "auto", marginBottom: 16 }}>
          {chat.members.map((member) => {
            const isTargetOwner = member.role === "OWNER";
            const isMe = member.userId === currentUserId;

            return (
              <div
                key={member.userId}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "8px 0",
                  borderBottom: "1px solid #f3f4f6",
                  gap: 8,
                }}
              >
                <span style={{ fontWeight: isMe ? 600 : 400, flex: 1 }}>
                  {member.user.displayName}
                </span>

                {/* Выбор роли: OWNER может менять роли всем, кроме себя */}
                {isOwner && !isTargetOwner ? (
                  <select
                    value={member.role}
                    disabled={busy}
                    onChange={(e) =>
                      onChangeRole(
                        chat.id,
                        member.userId,
                        e.target.value as "ADMIN" | "MEMBER" | "READONLY",
                      )
                    }
                    style={{
                      padding: "4px 6px",
                      borderRadius: 6,
                      fontSize: 12,
                    }}
                  >
                    <option value="ADMIN">{t("groupRoles.ADMIN")}</option>
                    <option value="MEMBER">{t("groupRoles.MEMBER")}</option>
                    <option value="READONLY">{t("groupRoles.READONLY")}</option>
                  </select>
                ) : (
                  <span
                    style={{
                      fontSize: 12,
                      color: "#6b7280",
                      padding: "2px 8px",
                      background: "#f3f4f6",
                      borderRadius: 4,
                    }}
                  >
                    {t(`groupRoles.${member.role}`)}
                  </span>
                )}

                {/* Кнопка исключения (OWNER/ADMIN могут исключать не-владельцев) */}
                {canManageMembers && !isTargetOwner && !isMe && (
                  <button
                    type="button"
                    disabled={busy}
                    title={t("groupRoles.removeMember")}
                    onClick={() => onRemoveMember(chat.id, member.userId)}
                    style={{
                      background: "none",
                      border: "none",
                      cursor: "pointer",
                      color: "#dc2626",
                    }}
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Кнопка выхода из группы (для всех, кроме OWNER) */}
        {!isOwner && (
          <button
            type="button"
            disabled={busy}
            onClick={handleLeave}
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              padding: "8px 12px",
              background: "#fee2e2",
              color: "#dc2626",
              border: "none",
              borderRadius: 8,
              cursor: "pointer",
            }}
          >
            <LogOut size={16} />
            <span>{t("groupRoles.leaveGroup")}</span>
          </button>
        )}
      </div>
    </div>
  );
};
