import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Camera,
  Check,
  ImageOff,
  LogOut,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { type ChatItem, type SearchUserResult } from "../types/chat.types";
import { ChatApiClient } from "../services/api.client";
import { UserAvatar } from "./UserAvatar";
import { showConfirmDialog } from "./ConfirmModalHost";

interface GroupSettingsModalProps {
  chat: ChatItem;
  currentUserId: string;
  apiClient: ChatApiClient;
  onClose: () => void;
  onSearchUsers: (query: string) => Promise<SearchUserResult[]>;
  onAddMember: (chatId: string, user: SearchUserResult) => Promise<void>;
  onChangeRole: (
    chatId: string,
    targetUserId: string,
    role: "ADMIN" | "MEMBER" | "READONLY",
  ) => Promise<void>;
  onRemoveMember: (chatId: string, targetUserId: string) => Promise<void>;
  onUploadGroupAvatar: (chatId: string, file: File) => Promise<void>;
  onUpdateGroupInfo: (
    chatId: string,
    data: { title?: string; avatarUrl?: string | null },
  ) => Promise<void>;
  onDeleteGroup: (chatId: string) => Promise<void>;
}

export const GroupSettingsModal: React.FC<GroupSettingsModalProps> = ({
  chat,
  currentUserId,
  apiClient,
  onClose,
  onSearchUsers,
  onAddMember,
  onChangeRole,
  onRemoveMember,
  onUploadGroupAvatar,
  onUpdateGroupInfo,
  onDeleteGroup,
}) => {
  const { t } = useTranslation();
  const [titleInput, setTitleInput] = useState(chat.title || "");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchUserResult[]>([]);
  const [busy, setBusy] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [allLoaded, setAllLoaded] = useState(false);

  useEffect(() => {
    setTitleInput(chat.title || "");
  }, [chat.title]);

  const myMember = chat.members.find((m) => m.userId === currentUserId);
  const isOwner = myMember?.role === "OWNER";
  const canManageMembers = isOwner || myMember?.role === "ADMIN";
  const handleGroupAvatarChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      await onUploadGroupAvatar(chat.id, file);
    } finally {
      setBusy(false);
      e.target.value = "";
    }
  };

  const handleClearGroupAvatar = async () => {
    setBusy(true);
    try {
      await onUpdateGroupInfo(chat.id, { avatarUrl: null });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTitle = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = titleInput.trim();
    if (trimmed.length < 2 || trimmed === chat.title) return;
    setBusy(true);
    try {
      await onUpdateGroupInfo(chat.id, { title: trimmed });
    } finally {
      setBusy(false);
    }
  };

  const loadCandidateUsers = async (val: string) => {
    const users = await onSearchUsers(val);
    const existingIds = new Set(chat.members.map((m) => m.userId));
    setSearchResults(users.filter((u) => !existingIds.has(u.id)));
    setAllLoaded(true);
  };

  const handleSearchFocus = () => {
    if (!allLoaded && searchResults.length === 0) {
      loadCandidateUsers(searchQuery);
    }
  };

  const handleSearch = async (val: string) => {
    setSearchQuery(val);
    await loadCandidateUsers(val);
  };

  // const handleSearch = async (val: string) => {
  //   setSearchQuery(val);
  //   if (val.trim().length < 2) {
  //     setSearchResults([]);
  //     return;
  //   }
  //   const users = await onSearchUsers(val);
  //   const existingIds = new Set(chat.members.map((m) => m.userId));
  //   setSearchResults(users.filter((u) => !existingIds.has(u.id)));
  // };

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

  const handleDeleteGroup = async () => {
    const confirmed = await showConfirmDialog({
      title: t("groupRoles.deleteGroup", "Удаление группы"),
      message: t(
        "groupRoles.confirmDeleteGroup",
        "Вы уверены, что хотите удалить эту группу для всех участников?",
      ),
      confirmText: t("groupRoles.deleteGroup", "Удалить группу"),
      danger: true,
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      await onDeleteGroup(chat.id);
      onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="ec-modal-overlay" onClick={onClose}>
      <div className="ec-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ec-modal-header">
          <div className="ec-row" style={{ flex: 1 }}>
            <div className="ec-avatar-cam-wrap">
              <UserAvatar
                displayName={chat.title || "Group"}
                avatarUrl={chat.avatarUrl}
                apiClient={apiClient}
                size={46}
              />
              {canManageMembers && (
                <>
                  <input
                    type="file"
                    accept="image/*"
                    ref={avatarInputRef}
                    hidden
                    onChange={handleGroupAvatarChange}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    title={t("settings.changeAvatar")}
                    onClick={() => avatarInputRef.current?.click()}
                    className="ec-avatar-cam-btn"
                  >
                    <Camera size={12} />
                  </button>
                </>
              )}
            </div>

            {canManageMembers && chat.avatarUrl && (
              <button
                type="button"
                disabled={busy}
                title={t("settings.removeAvatar", "Удалить аватар")}
                onClick={handleClearGroupAvatar}
                className="ec-btn-icon ec-btn-icon-danger"
              >
                <ImageOff size={16} />
              </button>
            )}

            {canManageMembers ? (
              <form
                className="ec-row"
                style={{ flex: 1 }}
                onSubmit={handleSaveTitle}
              >
                <input
                  type="text"
                  value={titleInput}
                  disabled={busy}
                  minLength={2}
                  maxLength={80}
                  onChange={(e) => setTitleInput(e.target.value)}
                  className="ec-input ec-input-sm"
                />
                <button
                  type="submit"
                  disabled={
                    busy ||
                    titleInput.trim().length < 2 ||
                    titleInput.trim() === chat.title
                  }
                  className="ec-btn-primary"
                >
                  <Check size={14} />
                </button>
              </form>
            ) : (
              <strong>{chat.title}</strong>
            )}
          </div>

          <button type="button" onClick={onClose} className="ec-btn-icon">
            <X size={20} />
          </button>
        </div>

        {canManageMembers && (
          <div>
            <div className="ec-label-sm">{t("groupRoles.addMember")}</div>
            <input
              type="text"
              value={searchQuery}
              disabled={busy}
              onFocus={handleSearchFocus}
              onChange={(e) => handleSearch(e.target.value)}
              placeholder={t("common.search")}
              className="ec-input"
            />
            {searchResults.length > 0 && (
              <div className="ec-modal-list">
                {searchResults.map((u) => (
                  <div
                    key={u.id}
                    onClick={() => handleAdd(u)}
                    className="ec-modal-row selectable"
                  >
                    <div className="ec-row">
                      <UserAvatar
                        displayName={u.displayName}
                        avatarUrl={u.avatarUrl}
                        apiClient={apiClient}
                        size={26}
                      />
                      <span>{u.displayName}</span>
                    </div>
                    <UserPlus size={16} color="#2563eb" />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="ec-modal-list">
          {chat.members.map((member) => {
            const isTargetOwner = member.role === "OWNER";
            const isMe = member.userId === currentUserId;

            return (
              <div key={member.userId} className="ec-modal-row">
                <div
                  className="ec-row"
                  style={{ flex: 1, minWidth: 0, overflow: "hidden" }}
                >
                  <UserAvatar
                    displayName={member.user.displayName}
                    avatarUrl={member.user.avatarUrl}
                    apiClient={apiClient}
                    size={28}
                  />
                  <span className="ec-truncate">{member.user.displayName}</span>
                </div>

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
                    className="ec-input-sm"
                  >
                    <option value="ADMIN">{t("groupRoles.ADMIN")}</option>
                    <option value="MEMBER">{t("groupRoles.MEMBER")}</option>
                    <option value="READONLY">{t("groupRoles.READONLY")}</option>
                  </select>
                ) : (
                  <span className="ec-role-badge">
                    {t(`groupRoles.${member.role}`)}
                  </span>
                )}

                {canManageMembers && !isTargetOwner && !isMe && (
                  <button
                    type="button"
                    disabled={busy}
                    title={t("groupRoles.removeMember")}
                    onClick={() => onRemoveMember(chat.id, member.userId)}
                    className="ec-btn-icon ec-btn-icon-danger"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {isOwner ? (
          <button
            type="button"
            disabled={busy}
            onClick={handleDeleteGroup}
            className="ec-btn-danger-full"
          >
            <Trash2 size={16} />
            <span>{t("groupRoles.deleteGroup", "Удалить группу")}</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={handleLeave}
            className="ec-btn-danger-full"
          >
            <LogOut size={16} />
            <span>{t("groupRoles.leaveGroup")}</span>
          </button>
        )}
      </div>
    </div>
  );
};
