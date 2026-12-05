import { StyleSheet } from "react-native";
import { ChatTheme } from "./theme";

export const chatRoomStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ChatTheme.colors.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: ChatTheme.spacing.md,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: ChatTheme.colors.border,
    backgroundColor: ChatTheme.colors.surface,
  },
  backBtn: {
    padding: ChatTheme.spacing.sm,
    marginRight: 6,
  },
  backText: {
    fontSize: 22,
    color: ChatTheme.colors.primary,
    fontWeight: "600",
  },
  headerCenter: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: ChatTheme.colors.textMain,
  },
  typingText: {
    fontSize: 12,
    color: ChatTheme.colors.primary,
  },
  e2eText: {
    fontSize: 11,
    color: ChatTheme.colors.e2e,
  },
  messagesList: {
    padding: 14,
  },
  msgRow: {
    marginBottom: ChatTheme.spacing.md,
    maxWidth: "78%",
  },
  msgRowOwn: {
    alignSelf: "flex-end",
    alignItems: "flex-end",
  },
  msgRowPeer: {
    alignSelf: "flex-start",
    alignItems: "flex-start",
  },
  senderName: {
    fontSize: 12,
    color: ChatTheme.colors.textSecondary,
    marginBottom: 3,
  },
  bubble: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
  },
  bubbleOwn: {
    backgroundColor: ChatTheme.colors.primary,
  },
  bubblePeer: {
    backgroundColor: ChatTheme.colors.surfaceMuted,
  },
  msgText: {
    fontSize: 15,
    color: ChatTheme.colors.textMain,
  },
  fileLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: "#1f2937",
    marginBottom: ChatTheme.spacing.xs,
  },
  textOwn: {
    color: ChatTheme.colors.textInverse,
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
    marginTop: ChatTheme.spacing.xs,
  },
  timeText: {
    fontSize: 10,
    color: ChatTheme.colors.textSecondary,
  },
  timeOwn: {
    color: ChatTheme.colors.textInverseMuted,
  },
  statusIcon: {
    fontSize: 10,
    color: ChatTheme.colors.statusRead,
  },
  readOnlyBox: {
    padding: 14,
    backgroundColor: ChatTheme.colors.surfaceMuted,
    alignItems: "center",
  },
  readOnlyText: {
    color: ChatTheme.colors.textSecondary,
    fontSize: 13,
  },
  inputBar: {
    flexDirection: "row",
    alignItems: "center",
    padding: ChatTheme.spacing.sm,
    borderTopWidth: 1,
    borderTopColor: ChatTheme.colors.border,
    backgroundColor: ChatTheme.colors.background,
    gap: 6,
  },
  attachBtn: {
    padding: 6,
  },
  attachIcon: {
    fontSize: 20,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: ChatTheme.colors.borderInput,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: ChatTheme.spacing.sm,
    fontSize: 15,
    maxHeight: 100,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: ChatTheme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  sendBtnDisabled: {
    opacity: 0.5,
  },
  sendText: {
    color: ChatTheme.colors.textInverse,
    fontSize: 16,
  },
});
