import React, { useMemo } from "react";
import { type MessageReactionItem } from "./message.types";

interface MessageReactionsBarProps {
  reactions?: MessageReactionItem[];
  currentUserId: string;
  onToggle: (emoji: string) => void;
}

export const MessageReactionsBar: React.FC<MessageReactionsBarProps> = ({
  reactions,
  currentUserId,
  onToggle,
}) => {
  const grouped = useMemo(() => {
    const map = new Map<
      string,
      { emoji: string; count: number; hasMine: boolean; users: string[] }
    >();
    for (const r of reactions || []) {
      const entry = map.get(r.emoji) || {
        emoji: r.emoji,
        count: 0,
        hasMine: false,
        users: [],
      };
      entry.count += 1;
      if (r.userId === currentUserId) entry.hasMine = true;
      entry.users.push(r.user.displayName);
      map.set(r.emoji, entry);
    }
    return Array.from(map.values());
  }, [reactions, currentUserId]);

  if (grouped.length === 0) return null;

  return (
    <div className="ec-reactions-list">
      {grouped.map((r) => (
        <button
          key={r.emoji}
          type="button"
          title={r.users.join(", ")}
          className={`ec-reaction-chip ${r.hasMine ? "mine" : ""}`}
          onClick={() => onToggle(r.emoji)}
        >
          <span>{r.emoji}</span>
          <span>{r.count}</span>
        </button>
      ))}
    </div>
  );
};
