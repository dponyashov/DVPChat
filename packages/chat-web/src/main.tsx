import React from "react";
import ReactDOM from "react-dom/client";
import { UserManager } from "oidc-client-ts";
import "./i18n";
import "./styles/chat.css";
import { type TokenProvider } from "./services/api.client";
import { ChatApp } from "./ChatApp";

export interface MountChatOptions {
  apiUrl?: string;
  getAccessToken: TokenProvider;
}

// 1. Метод для встраивания чата в другое приложение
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

// Делаем метод доступным глобально для внешнего приложения
(window as any).EnterpriseChat = { mount: mountChat };

// 2. Автозапуск в самостоятельном режиме (через Keycloak), если на странице есть #root
const standaloneContainer = document.getElementById("chat-standalone-root");
if (standaloneContainer) {
  const userManager = new UserManager({
    authority: `${window.location.origin}/auth/realms/chat`,
    client_id: "chat-web-client",
    redirect_uri: window.location.origin,
    response_type: "code",
    scope: "openid profile email",
  });

  const getKeycloakToken: TokenProvider = async () => {
    // Обработка редиректа после логина в Keycloak
    if (window.location.search.includes("code=")) {
      const user = await userManager.signinRedirectCallback();
      window.history.replaceState({}, document.title, window.location.pathname);
      return user.access_token;
    }

    let user = await userManager.getUser();
    if (!user || user.expired) {
      try {
        user = await userManager.signinSilent();
      } catch {
        await userManager.signinRedirect();
        return null;
      }
    }
    return user?.access_token || null;
  };

  mountChat(standaloneContainer, {
    apiUrl: "", // В проде запросы идут через Nginx на тот же домен (/api, /socket.io)
    getAccessToken: getKeycloakToken,
  });
}
