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
  encryptedGroupKey: string | null;
  lastReadAt?: string;
  user: {
    id: string;
    displayName: string;
    avatarUrl?: string | null;
    publicKey: string | null;
  };
}

export interface ChatItem {
  id: string;
  type: "PRIVATE" | "GROUP";
  title: string | null;
  avatarUrl?: string | null;
  unreadCount?: number;
  members: ChatMemberInfo[];
}

export interface SearchUserResult {
  id: string;
  displayName: string;
  avatarUrl?: string | null;
  publicKey: string | null;
}
