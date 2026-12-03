import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { chatLocales } from "@chat/core";

i18n.use(initReactI18next).init({
  resources: {
    ru: { translation: chatLocales.ru },
    en: { translation: chatLocales.en },
  },
  lng: "ru", // Язык по умолчанию до загрузки профиля
  fallbackLng: "en",
  interpolation: {
    escapeValue: false,
  },
});

export default i18n;
