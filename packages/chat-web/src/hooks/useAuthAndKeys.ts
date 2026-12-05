import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChatCryptoService } from "@chat/core";
import { ChatApiClient } from "../services/api.client";
import {
  KeyStorageService,
  type StoredCryptoKeys,
} from "../services/key-storage.service";
import { type UserProfile } from "../types/chat.types";

export function useAuthAndKeys(
  apiClient: ChatApiClient,
  cryptoService: ChatCryptoService,
  keyStorage: KeyStorageService,
) {
  const { t, i18n } = useTranslation();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [unlockedKeys, setUnlockedKeys] = useState<StoredCryptoKeys | null>(
    null,
  );
  const [loading, setLoading] = useState(true);

  const getAutoSecret = (u: UserProfile) => `${u.id}:${u.oauthSub}`;

  useEffect(() => {
    let cancelled = false;

    apiClient
      .request<UserProfile>("/api/users/me")
      .then(async (user) => {
        if (cancelled) return;
        setProfile(user);
        if (user.language) i18n.changeLanguage(user.language);

        // 1. Проверяем кэш ключей в IndexedDB
        const cached = await keyStorage.loadKeys(user.id);
        if (cached && !cancelled) {
          setUnlockedKeys(cached);
          return;
        }

        // 2. Автоматическая разблокировка, если пользователь выбрал режим без PIN-кода
        if (user.encryptedPrivateKey && user.keySalt && !user.hasCustomPin) {
          const keys = await cryptoService.unlockPrivateKeys(
            user.encryptedPrivateKey,
            user.keySalt,
            getAutoSecret(user),
          );
          const stored = await keyStorage.saveKeys(user.id, keys);
          if (!cancelled) setUnlockedKeys(stored);
        }
      })
      .catch((err) => console.error("Auth error:", err))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [apiClient, cryptoService, keyStorage, i18n]);

  const submitPin = useCallback(
    async (pinCode?: string): Promise<string | null> => {
      if (!profile) return null;

      const useCustomPin = Boolean(pinCode && pinCode.trim().length > 0);
      if (useCustomPin && pinCode!.trim().length < 4) {
        return t("encryption.pinPlaceholder");
      }

      const secret = useCustomPin ? pinCode!.trim() : getAutoSecret(profile);

      try {
        if (!profile.encryptedPrivateKey || !profile.keySalt) {
          const generated =
            await cryptoService.generateAndEncryptUserKeys(secret);
          await apiClient.request("/api/users/me/keys", {
            method: "PATCH",
            body: JSON.stringify({
              publicKey: generated.publicKey,
              encryptedPrivateKey: generated.encryptedPrivateKey,
              keySalt: generated.keySalt,
              hasCustomPin: useCustomPin,
            }),
          });
          setProfile((prev) =>
            prev
              ? {
                  ...prev,
                  publicKey: generated.publicKey,
                  encryptedPrivateKey: generated.encryptedPrivateKey,
                  keySalt: generated.keySalt,
                  hasCustomPin: useCustomPin,
                }
              : null,
          );
          const stored = await keyStorage.saveKeys(
            profile.id,
            generated.unlockedKeys,
          );
          setUnlockedKeys(stored);
        } else {
          const keys = await cryptoService.unlockPrivateKeys(
            profile.encryptedPrivateKey,
            profile.keySalt,
            secret,
          );
          const stored = await keyStorage.saveKeys(profile.id, keys);
          setUnlockedKeys(stored);
        }
        return null;
      } catch {
        return t("encryption.wrongPin");
      }
    },
    [profile, apiClient, cryptoService, keyStorage, t],
  );

  const lockChat = useCallback(async () => {
    if (!profile || !profile.hasCustomPin) return;
    await keyStorage.clearKeys(profile.id);
    setUnlockedKeys(null);
  }, [profile, keyStorage]);

  return {
    profile,
    setProfile,
    unlockedKeys,
    loading,
    submitPin,
    lockChat,
  };
}
