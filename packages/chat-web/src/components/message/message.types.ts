export interface MessageReactionItem {
  id: string;
  messageId: string;
  userId: string;
  emoji: string;
  user: { id: string; displayName: string };
}

export interface AttachmentMeta {
  objectKey: string;
  fileKey: string;
  fileIv: string;
  fileName: string;
  mimeType: string;
  size: number;
}

export interface ForwardedPayload {
  senderName?: string;
  text: string;
  attachment?: AttachmentMeta;
}

export interface RawMessage {
  id: string;
  chatId: string;
  senderId: string;
  ciphertext: string;
  iv: string;
  isEdited?: boolean;
  isDeleted?: boolean;
  createdAt: string;
  status?: "sending" | "sent";
  sender: { id: string; displayName: string; avatarUrl?: string | null };
  reactions?: MessageReactionItem[];
}

export interface ForwardData {
  text: string;
  attachment?: AttachmentMeta;
  originalAuthorName: string;
}
