import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import type { SearchUserResult } from "../types/chat.types";

interface NewChatModalProps {
  onClose: () => void;
  onSearch: (query: string) => Promise<SearchUserResult[]>;
  onCreate: (users: SearchUserResult[], groupTitle: string) => Promise<void>;
}

export const NewChatModal: React.FC<NewChatModalProps> = ({
  onClose,
  onSearch,
  onCreate,
}) => {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchUserResult[]>([]);
  const [selected, setSelected] = useState<SearchUserResult[]>([]);
  const [groupTitle, setGroupTitle] = useState("");

  const handleQueryChange = async (val: string) => {
    setQuery(val);
    setResults(await onSearch(val));
  };

  const handleCreate = async () => {
    await onCreate(selected, groupTitle);
    onClose();
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.4)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 50,
      }}
    >
      <div
        style={{
          background: "#fff",
          padding: 20,
          borderRadius: 12,
          width: 380,
        }}
      >
        <h3 style={{ marginTop: 0 }}>
          {t("chats.newPrivate")} / {t("chats.newGroup")}
        </h3>
        <input
          type="text"
          placeholder={t("chats.groupTitlePlaceholder")}
          value={groupTitle}
          onChange={(e) => setGroupTitle(e.target.value)}
          style={{
            width: "100%",
            padding: 8,
            marginBottom: 10,
            borderRadius: 6,
            border: "1px solid #ddd",
          }}
        />
        <input
          type="text"
          placeholder={t("common.search")}
          value={query}
          onChange={(e) => handleQueryChange(e.target.value)}
          style={{
            width: "100%",
            padding: 8,
            marginBottom: 10,
            borderRadius: 6,
            border: "1px solid #ddd",
          }}
        />
        <div style={{ maxHeight: 150, overflowY: "auto", marginBottom: 12 }}>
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
                style={{
                  padding: 8,
                  cursor: "pointer",
                  background: isSelected ? "#dbeafe" : "transparent",
                  borderRadius: 6,
                }}
              >
                {u.displayName}
              </div>
            );
          })}
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button onClick={onClose}>{t("common.cancel")}</button>
          <button
            onClick={handleCreate}
            disabled={selected.length === 0}
            style={{
              background: "#2563eb",
              color: "#fff",
              border: "none",
              padding: "8px 14px",
              borderRadius: 6,
              cursor: "pointer",
            }}
          >
            {t("chats.send")}
          </button>
        </div>
      </div>
    </div>
  );
};
