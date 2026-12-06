export * from "./crypto/crypto.service";
export * from "./crypto/subtle-fallback";
import ru from "./locales/ru.json";
import en from "./locales/en.json";

export const chatLocales = {
  ru,
  en,
} as const;

export type SupportedLanguage = keyof typeof chatLocales;
