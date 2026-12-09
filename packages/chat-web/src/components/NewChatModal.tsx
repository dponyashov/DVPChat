import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { type SearchUserResult } from "../types/chat.types";
import { ChatApiClient } from "../services/api.client";
import { UserAvatar } from "./UserAvatar";

interface NewChatModalProps {
  apiClient: ChatApiClient;
  onClose: () => void;
  onSearch: (query: string) => Promise<SearchUserResult[]>;
  onCreate: (users: SearchUserResult[], groupTitle: string) => Promise<void>;
}

export const NewChatModal: React.FC<NewChatModalProps> = ({
  apiClient,
  onClose,
  onSearch,
  onCreate,
}) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchUserResult[]>([]);
  const [selected, setSelected] = useState<SearchUserResult[]>([]);
  const [groupTitle, setGroupTitle] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleQueryChange = async (val: string) => {
    setQuery(val);
    setResults(await onSearch(val));
  };

  const handleCreate = async () => {
    if (submitting || selected.length === 0) return;
    setSubmitting(true);
    try {
      await onCreate(selected, groupTitle);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="ec-modal-overlay">
      <div className="ec-modal">
        <div className="ec-modal-header">
          <strong>
            {t("chats.newPrivate")} / {t("chats.newGroup")}
          </strong>
          <button type="button" onClick={onClose} className="ec-btn-icon">
            <X size={18} />
          </button>
        </div>

        <input
          type="text"
          placeholder={t("chats.groupTitlePlaceholder")}
          value={groupTitle}
          onChange={(e) => setGroupTitle(e.target.value)}
          className="ec-input"
        />

        <input
          type="text"
          placeholder={t("common.search")}
          value={query}
          onChange={(e) => handleQueryChange(e.target.value)}
          className="ec-input"
        />

        <div className="ec-modal-list">
          {results.map((u) => {
            const isSelected = selected.some((s) => s.id === u.id);
            return (
              <div
                key={u.id}
                onClick={() =>
                  setSelected((prev) =>
                    isSelected
                      ? prev.filter((x) => x.id !== u.id)
                      : [...prev, u],
                  )
                }
                className={`ec-modal-row selectable ${isSelected ? "selected" : ""}`}
              >
                <div className="ec-row">
                  <UserAvatar
                    displayName={u.displayName}
                    avatarUrl={u.avatarUrl}
                    apiClient={apiClient}
                    size={28}
                  />
                  <span>{u.displayName}</span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="ec-row" style={{ justifyContent: "flex-end" }}>
          <button type="button" onClick={onClose} className="ec-btn-secondary">
            {t("common.cancel")}
          </button>
          <button
            type="button"
            onClick={handleCreate}
            disabled={selected.length === 0 || submitting}
            className="ec-btn-primary"
          >
            {t("chats.send")}
          </button>
        </div>
      </div>
    </div>
  );
};
