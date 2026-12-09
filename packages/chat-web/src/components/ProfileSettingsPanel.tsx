import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Check, Trash2 } from "lucide-react";
import { type UserProfile } from "../types/chat.types";
import { ChatApiClient } from "../services/api.client";
import { UserAvatar } from "./UserAvatar";

interface ProfileSettingsPanelProps {
  profile: UserProfile;
  apiClient: ChatApiClient;
  onUpdateProfile: (data: {
    displayName?: string;
    language?: string;
  }) => Promise<void>;
  onUploadAvatar: (file: File) => Promise<void>;
  onClearAvatar: () => Promise<void>;
}

export const ProfileSettingsPanel: React.FC<ProfileSettingsPanelProps> = ({
  profile,
  apiClient,
  onUpdateProfile,
  onUploadAvatar,
  onClearAvatar,
}) => {
  const { t } = useTranslation();
  const [nameInput, setNameInput] = useState(profile.displayName);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [fontSize, setFontSize] = useState<string>(
    () => localStorage.getItem("ec_font_size") || "14.5px",
  );

  const handleFontSizeChange = (size: string) => {
    setFontSize(size);
    localStorage.setItem("ec_font_size", size);
    const appEl = document.querySelector(".ec-app") as HTMLElement | null;
    if (appEl) appEl.style.setProperty("--ec-msg-font-size", size);
  };

  useEffect(() => {
    setNameInput(profile.displayName);
  }, [profile.displayName]);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (trimmed.length < 2 || trimmed === profile.displayName) return;

    setSaving(true);
    try {
      await onUpdateProfile({ displayName: trimmed });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaving(true);
    try {
      await onUploadAvatar(file);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ec-settings-panel">
      <div className="ec-row">
        <UserAvatar
          displayName={profile.displayName}
          avatarUrl={profile.avatarUrl}
          apiClient={apiClient}
          size={40}
        />
        <input
          type="file"
          accept="image/*"
          ref={fileInputRef}
          hidden
          onChange={handleAvatarFile}
        />
        <button
          type="button"
          disabled={saving}
          onClick={() => fileInputRef.current?.click()}
          className="ec-btn-secondary"
        >
          {t("settings.changeAvatar")}
        </button>
        {profile.avatarUrl && (
          <button
            type="button"
            disabled={saving}
            title={t("settings.removeAvatar", "Удалить аватар")}
            onClick={async () => {
              setSaving(true);
              try {
                await onClearAvatar();
              } finally {
                setSaving(false);
              }
            }}
            className="ec-btn-icon ec-btn-icon-danger"
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>

      <form onSubmit={handleSaveName}>
        <div className="ec-label-sm">{t("settings.displayName")}</div>
        <div className="ec-row">
          <input
            type="text"
            value={nameInput}
            disabled={saving}
            minLength={2}
            maxLength={50}
            onChange={(e) => setNameInput(e.target.value)}
            className="ec-input ec-input-sm"
          />
          <button
            type="submit"
            disabled={
              saving ||
              nameInput.trim().length < 2 ||
              nameInput.trim() === profile.displayName
            }
            className="ec-btn-primary"
          >
            <Check size={16} />
          </button>
        </div>
        {savedNotice && (
          <div className="ec-success-text">{t("settings.saved")}</div>
        )}
      </form>

      <div>
        <div className="ec-label-sm">{t("settings.language")}</div>
        <select
          value={profile.language}
          onChange={(e) => onUpdateProfile({ language: e.target.value })}
          className="ec-input ec-input-sm"
        >
          <option value="ru">{t("settings.languages.ru")}</option>
          <option value="en">{t("settings.languages.en")}</option>
        </select>
      </div>
      <div>
        <div className="ec-label-sm">
          {t("settings.fontSize", "Размер шрифта")}
        </div>
        <select
          value={fontSize}
          onChange={(e) => handleFontSizeChange(e.target.value)}
          className="ec-input ec-input-sm"
        >
          <option value="13px">
            {t("settings.fontSizes.small", "Мелкий (13px)")}
          </option>
          <option value="14.5px">
            {t("settings.fontSizes.medium", "Обычный (14.5px)")}
          </option>
          <option value="16.5px">
            {t("settings.fontSizes.large", "Крупный (16.5px)")}
          </option>
        </select>
      </div>
    </div>
  );
};
