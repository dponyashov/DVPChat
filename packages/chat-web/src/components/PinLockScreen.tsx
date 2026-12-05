import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Lock } from "lucide-react";

interface PinLockScreenProps {
  isFirstSetup: boolean;
  onSubmitPin: (pin?: string) => Promise<string | null>;
}

export const PinLockScreen: React.FC<PinLockScreenProps> = ({
  isFirstSetup,
  onSubmitPin,
}) => {
  const { t } = useTranslation();
  const [mode, setMode] = useState<"custom" | "auto">("custom");
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const errMsg = await onSubmitPin(
      isFirstSetup && mode === "auto" ? undefined : pin,
    );
    if (errMsg) setError(errMsg);
    setSubmitting(false);
  };

  const isAutoSetup = isFirstSetup && mode === "auto";

  return (
    <div className="ec-pin-box">
      <div className="ec-pin-header">
        <Lock size={24} color="#2563eb" />
        <h2 className="ec-pin-title">
          {isFirstSetup
            ? t("encryption.setupTitle")
            : t("encryption.unlockTitle")}
        </h2>
      </div>

      <p className="ec-pin-desc">
        {isFirstSetup
          ? t("encryption.setupDescription")
          : t("encryption.unlockDescription")}
      </p>

      <form onSubmit={handleSubmit} className="ec-pin-form">
        {isFirstSetup && (
          <div className="ec-pin-form">
            <label
              className="ec-row"
              style={{ cursor: "pointer", fontSize: 13 }}
            >
              <input
                type="radio"
                name="pinMode"
                checked={mode === "custom"}
                onChange={() => setMode("custom")}
              />
              <span>{t("encryption.setupModeCustom")}</span>
            </label>

            <label
              className="ec-row"
              style={{ cursor: "pointer", fontSize: 13 }}
            >
              <input
                type="radio"
                name="pinMode"
                checked={mode === "auto"}
                onChange={() => setMode("auto")}
              />
              <span>{t("encryption.setupModeAuto")}</span>
            </label>
          </div>
        )}

        {!isAutoSetup && (
          <input
            type="password"
            value={pin}
            disabled={submitting}
            onChange={(e) => setPin(e.target.value)}
            placeholder={t("encryption.pinPlaceholder")}
            className="ec-input"
          />
        )}

        {error && <span className="ec-error-text">{error}</span>}

        <button
          type="submit"
          disabled={submitting || (!isAutoSetup && pin.length < 4)}
          className="ec-btn-primary"
        >
          {isAutoSetup
            ? t("encryption.autoSetupButton")
            : t("encryption.confirmPin")}
        </button>
      </form>
    </div>
  );
};
