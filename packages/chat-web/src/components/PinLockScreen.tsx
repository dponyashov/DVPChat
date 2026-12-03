import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { Lock } from "lucide-react";

interface PinLockScreenProps {
  isFirstSetup: boolean;
  onSubmitPin: (pin: string) => Promise<string | null>;
}

export const PinLockScreen: React.FC<PinLockScreenProps> = ({
  isFirstSetup,
  onSubmitPin,
}) => {
  const { t } = useTranslation();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    const errMsg = await onSubmitPin(pin);
    if (errMsg) setError(errMsg);
    setSubmitting(false);
  };

  return (
    <div
      style={{
        maxWidth: 400,
        margin: "60px auto",
        padding: 24,
        border: "1px solid #e5e7eb",
        borderRadius: 12,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          marginBottom: 12,
        }}
      >
        <Lock size={24} color="#2563eb" />
        <h2 style={{ margin: 0, fontSize: 18 }}>
          {isFirstSetup
            ? t("encryption.setupTitle")
            : t("encryption.unlockTitle")}
        </h2>
      </div>
      <p style={{ color: "#4b5563", fontSize: 14, marginBottom: 16 }}>
        {isFirstSetup
          ? t("encryption.setupDescription")
          : t("encryption.unlockDescription")}
      </p>
      <form
        onSubmit={handleSubmit}
        style={{ display: "flex", flexDirection: "column", gap: 12 }}
      >
        <input
          type="password"
          value={pin}
          disabled={submitting}
          onChange={(e) => setPin(e.target.value)}
          placeholder={t("encryption.pinPlaceholder")}
          style={{ padding: 10, borderRadius: 8, border: "1px solid #d1d5db" }}
        />
        {error && (
          <span style={{ color: "#dc2626", fontSize: 13 }}>{error}</span>
        )}
        <button
          type="submit"
          disabled={submitting || pin.length < 4}
          style={{
            padding: 10,
            background: "#2563eb",
            color: "#fff",
            border: "none",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          {t("encryption.confirmPin")}
        </button>
      </form>
    </div>
  );
};
