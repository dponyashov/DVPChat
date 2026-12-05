import React, { useState } from "react";
import ReactDOM from "react-dom/client";
import "./i18n";
import "./styles/chat.css";
import { type TokenProvider } from "./services/api.client";
import { ChatApp } from "./ChatApp";
import {
  KeycloakAuthScreen,
  type AuthTokens,
} from "./components/KeycloakAuthScreen";

export interface MountChatOptions {
  apiUrl?: string;
  getAccessToken: TokenProvider;
}

export function mountChat(container: HTMLElement, options: MountChatOptions) {
  const root = ReactDOM.createRoot(container);
  root.render(
    <React.StrictMode>
      <ChatApp
        apiUrl={options.apiUrl || ""}
        getAccessToken={options.getAccessToken}
      />
    </React.StrictMode>,
  );

  return () => root.unmount();
}

(window as any).EnterpriseChat = { mount: mountChat };

const ACCESS_KEY =
  import.meta.env.VITE_ACCESS_TOKEN_KEY || "chat_kc_access_token";
const REFRESH_KEY =
  import.meta.env.VITE_REFRESH_TOKEN_KEY || "chat_kc_refresh_token";

function isTokenExpired(token: string): boolean {
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    return payload.exp * 1000 < Date.now() + 15_000;
  } catch {
    return true;
  }
}

const StandaloneCustomAuthRoot: React.FC = () => {
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    localStorage.getItem(ACCESS_KEY),
  );

  const handleAuthSuccess = (tokens: AuthTokens) => {
    localStorage.setItem(ACCESS_KEY, tokens.accessToken);
    if (tokens.refreshToken) {
      localStorage.setItem(REFRESH_KEY, tokens.refreshToken);
    }
    setAccessToken(tokens.accessToken);
  };

  const handleLogout = () => {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
    setAccessToken(null);
  };

  if (!accessToken) {
    return <KeycloakAuthScreen apiUrl="" onSuccess={handleAuthSuccess} />;
  }

  const getAccessToken: TokenProvider = async () => {
    const current = localStorage.getItem(ACCESS_KEY);
    if (current && !isTokenExpired(current)) {
      return current;
    }

    const refreshToken = localStorage.getItem(REFRESH_KEY);
    if (!refreshToken) {
      handleLogout();
      return null;
    }

    const res = await fetch("/api/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });

    if (!res.ok) {
      handleLogout();
      return null;
    }

    const data = await res.json();
    localStorage.setItem(ACCESS_KEY, data.accessToken);
    if (data.refreshToken) {
      localStorage.setItem(REFRESH_KEY, data.refreshToken);
    }
    return data.accessToken;
  };

  return (
    <ChatApp
      apiUrl=""
      getAccessToken={getAccessToken}
      onLogout={handleLogout}
    />
  );
};

const standaloneContainer = document.getElementById("chat-standalone-root");
if (standaloneContainer) {
  ReactDOM.createRoot(standaloneContainer).render(
    <React.StrictMode>
      <StandaloneCustomAuthRoot />
    </React.StrictMode>,
  );
}
