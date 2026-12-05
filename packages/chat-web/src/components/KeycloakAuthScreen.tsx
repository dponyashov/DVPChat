import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import "../styles/auth.css";

export interface AuthTokens {
  accessToken: string;
  refreshToken?: string;
}

interface KeycloakAuthScreenProps {
  apiUrl?: string;
  onSuccess: (tokens: AuthTokens) => void;
}

export const KeycloakAuthScreen: React.FC<KeycloakAuthScreenProps> = ({
  apiUrl = "",
  onSuccess,
}) => {
  const { t } = useTranslation();
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const endpoint = isRegister ? "/api/auth/register" : "/api/auth/login";
      const res = await fetch(`${apiUrl}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          ...(isRegister ? { displayName } : {}),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || t("common.error"));
      }

      onSuccess({
        accessToken: data.accessToken,
        refreshToken: data.refreshToken,
      });
    } catch (err: any) {
      setError(err.message || t("common.error"));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ec-auth-wrapper">
      <form className="ec-auth-card" onSubmit={handleSubmit}>
        <h1 className="ec-auth-title">
          {isRegister ? t("auth.registerTitle") : t("auth.loginTitle")}
        </h1>
        <p className="ec-auth-subtitle">{t("auth.welcomeSubtitle")}</p>

        {isRegister && (
          <div className="ec-auth-field">
            <input
              type="text"
              required
              className="ec-auth-input"
              placeholder={t("auth.displayNamePlaceholder")}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </div>
        )}

        <div className="ec-auth-field">
          <input
            type="email"
            required
            className="ec-auth-input"
            placeholder={t("auth.emailPlaceholder")}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <div className="ec-auth-field">
          <input
            type="password"
            required
            minLength={6}
            className="ec-auth-input"
            placeholder={t("auth.passwordPlaceholder")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>

        {error && <div className="ec-auth-error">{error}</div>}

        <button
          type="submit"
          className="ec-auth-btn-primary"
          disabled={loading}
        >
          {loading
            ? t("common.loading")
            : isRegister
              ? t("auth.registerButton")
              : t("auth.loginButton")}
        </button>

        <button
          type="button"
          className="ec-auth-switch"
          onClick={() => {
            setIsRegister(!isRegister);
            setError(null);
          }}
        >
          {isRegister ? t("auth.switchToLogin") : t("auth.switchToRegister")}
        </button>
      </form>
    </div>
  );
};
