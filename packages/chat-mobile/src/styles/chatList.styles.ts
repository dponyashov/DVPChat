import { StyleSheet } from "react-native";
import { ChatTheme } from "./theme";

export const chatListStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: ChatTheme.colors.background,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: ChatTheme.spacing.lg,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: ChatTheme.colors.border,
    backgroundColor: ChatTheme.colors.surface,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: ChatTheme.colors.textMain,
  },
  headerActions: {
    flexDirection: "row",
    gap: 10,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: ChatTheme.colors.primaryLight,
    alignItems: "center",
    justifyContent: "center",
  },
  lockBtn: {
    backgroundColor: ChatTheme.colors.dangerBg,
  },
  iconBtnText: {
    fontSize: 16,
    fontWeight: "600",
  },
  listContent: {
    paddingBottom: 20,
  },
  chatRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: ChatTheme.spacing.lg,
    paddingVertical: ChatTheme.spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: ChatTheme.colors.surfaceMuted,
  },
  avatarWrap: {
    position: "relative",
    marginRight: ChatTheme.spacing.md,
  },
  avatarCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "#dbeafe",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: {
    color: ChatTheme.colors.primaryText,
    fontWeight: "700",
    fontSize: 16,
  },
  onlineDot: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: ChatTheme.colors.online,
    borderWidth: 2,
    borderColor: ChatTheme.colors.background,
  },
  chatInfo: {
    flex: 1,
  },
  chatTitle: {
    fontSize: 16,
    fontWeight: "600",
    color: ChatTheme.colors.textMain,
    marginBottom: 2,
  },
  chatSubtitle: {
    fontSize: 13,
    color: ChatTheme.colors.textSecondary,
  },
  unreadBadge: {
    backgroundColor: ChatTheme.colors.primary,
    borderRadius: 12,
    minWidth: 24,
    height: 24,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  unreadText: {
    color: ChatTheme.colors.textInverse,
    fontSize: 12,
    fontWeight: "700",
  },
  emptyBox: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: ChatTheme.spacing.xl,
  },
  emptyText: {
    color: ChatTheme.colors.textSecondary,
    fontSize: 15,
  },
});
