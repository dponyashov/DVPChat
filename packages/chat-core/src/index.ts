export * from "./crypto/crypto.service";
import ru from "./locales/ru.json";
import en from "./locales/en.json";

export const chatLocales = {
  ru,
  en,
} as const;

export type SupportedLanguage = keyof typeof chatLocales;
