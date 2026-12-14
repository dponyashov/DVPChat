import type { RawMessage } from "../components/message/message.types";

export interface UserProfile {
  id: string;
  oauthSub: string;
  displayName: string;
  avatarUrl: string | null;
  language: string;
  publicKey: string | null;
  encryptedPrivateKey: string | null;
  keySalt: string | null;
  hasCustomPin: boolean;
}

export interface ChatMemberInfo {
  userId: string;
  role: "OWNER" | "ADMIN" | "MEMBER" | "READONLY";
  encryptedGroupKey?: string | null;
  lastReadAt?: string;
  pinnedAt?: string | null;
  user: {
    id: string;
    displayName: string;
    avatarUrl?: string | null;
    publicKey?: string | null;
  };
}

export interface ChatItem {
  id: string;
  type: "PRIVATE" | "GROUP";
  title?: string | null;
  avatarUrl?: string | null;
  unreadCount?: number;
  pinnedAt?: string | null;
  members: ChatMemberInfo[];
  pinnedMessageId?: string | null;
  pinnedMessage?: RawMessage | null;
}

export interface SearchUserResult {
  id: string;
  displayName: string;
  avatarUrl?: string | null;
  publicKey: string | null;
  username?: string | null;
}
