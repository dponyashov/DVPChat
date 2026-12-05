// src/styles/pinScreen.styles.ts
import { StyleSheet } from "react-native";
import { ChatTheme } from "./theme";

export const pinScreenStyles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    padding: ChatTheme.spacing.xl,
    backgroundColor: ChatTheme.colors.background,
  },
  card: {
    padding: ChatTheme.spacing.lg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ChatTheme.colors.border,
    backgroundColor: ChatTheme.colors.surface,
    gap: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: ChatTheme.colors.textMain,
  },
  desc: {
    fontSize: 14,
    color: ChatTheme.colors.textSecondary,
  },
  radioRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 6,
    gap: 8,
  },
  radioText: {
    fontSize: 13,
    color: ChatTheme.colors.textMain,
    flex: 1,
  },
  input: {
    borderWidth: 1,
    borderColor: ChatTheme.colors.borderInput,
    borderRadius: 8,
    padding: 12,
    fontSize: 15,
    backgroundColor: ChatTheme.colors.background,
  },
  error: {
    color: "#dc2626",
    fontSize: 13,
  },
  button: {
    backgroundColor: ChatTheme.colors.primary,
    padding: 12,
    borderRadius: 8,
    alignItems: "center",
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonText: {
    color: ChatTheme.colors.textInverse,
    fontWeight: "600",
    fontSize: 15,
  },
});
