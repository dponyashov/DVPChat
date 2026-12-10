import {
  type AttachmentMeta,
  type ForwardedPayload,
} from "../message/message.types";

export interface ReplyTarget {
  id: string;
  senderName: string;
  textSnippet: string;
}

export interface EditTarget {
  id: string;
  currentText: string;
  attachment?: AttachmentMeta;
  replyTo?: ReplyTarget | null;
  forwardedMessage?: ForwardedPayload | null;
}
