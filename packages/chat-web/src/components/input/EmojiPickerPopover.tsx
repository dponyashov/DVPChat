import React from "react";

const QUICK_EMOJIS = [
  "😀",
  "😂",
  "🥰",
  "😎",
  "🤔",
  "👍",
  "👎",
  "❤️",
  "🔥",
  "🎉",
  "👏",
  "🙏",
  "😢",
  "😮",
  "😡",
  "✅",
];

interface EmojiPickerPopoverProps {
  visible: boolean;
  onSelect: (emoji: string) => void;
}

export const EmojiPickerPopover: React.FC<EmojiPickerPopoverProps> = ({
  visible,
  onSelect,
}) => {
  if (!visible) return null;

  return (
    <div className="ec-emoji-popover">
      {QUICK_EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          className="ec-emoji-btn"
          onClick={() => onSelect(emoji)}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
};
