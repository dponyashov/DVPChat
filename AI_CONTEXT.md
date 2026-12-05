# Project Context: DVPChat (Enterprise E2EE Messenger)

## 1. Общее описание

Корпоративный мессенджер со сквозным шифрованием (E2EE), работающий в двух режимах:

1. **Автономный режим (Standalone)**: собственная регистрация и вход через кастомные формы UI, хранение пользователей в Keycloak (`realm: chat`).
2. **Встраиваемый режим (Embedded Widget)**: подключение в стороннее «главное приложение» как JS/CSS-виджет (`window.EnterpriseChat.mount`) с авторизацией по JWT главного приложения (`EXTERNAL`).

---

## 2. Структура монорепозитория

```text
DVPChat/
├── docker-compose.dev.yml      # Инфраструктура: nginx, chat-api, postgres, redis, minio (seaweedfs), keycloak, mobile-android-builder
├── .env / .env.example         # Единые переменные окружения (DB, Redis, S3, Keycloak, External OAuth, VITE_*, EXPO_PUBLIC_*)
├── nginx/nginx.conf            # Reverse-proxy: /api -> chat-api, /socket.io -> WS, /auth -> keycloak, /chat-attachments -> S3, / -> chat-web/dist
└── packages/
    ├── chat-api/               # Backend: NestJS + Prisma + PostgreSQL + Redis + Socket.IO + S3 (Presigned URLs)
    ├── chat-core/              # Общая логика: Web Crypto E2EE (ECDH P-256 + RSA-OAEP + AES-GCM) и i18n-словари (ru.json, en.json)
    ├── chat-web/               # Frontend: React + TypeScript + Vite (сборка SPA + widget-бандл chat-widget.js)
    └── chat-mobile/            # Mobile: React Native + Expo SDK 58 (в процессе стабилизации сборки Android)
```

---

## 3. Архитектура авторизации и пользователей

### 3.1. Провайдеры (`AuthProvider` в Prisma)

- `KEYCLOAK`:
  - Вход/регистрация через кастомные экраны (`KeycloakAuthScreen.tsx`), отправляющие запросы на бэкенд:
    - `POST /api/auth/register` (`{ email, password, displayName }`) — создает пользователя в Keycloak через Admin REST API (разбивая `displayName` по пробелу на `firstName` и `lastName`, `requiredActions: []`) и сразу выполняет `login`.
    - `POST /api/auth/login` (`{ email, password }`) — получает токены через `grant_type=password`.
    - `POST /api/auth/refresh` (`{ refreshToken }`) — обновляет `accessToken`.
  - `MultiOAuthService` доверяет двум issuer для Keycloak: публичному (`KEYCLOAK_ISSUER`, например `http://localhost/auth/realms/chat`) и внутреннему Docker (`http://keycloak:8080/auth/realms/chat`).
- `EXTERNAL`:
  - Используется при встраивании виджета в главное приложение (`window.EnterpriseChat.mount(el, { apiUrl, getAccessToken })`).
  - Проверяется в `MultiOAuthService` по `HS256` (`EXTERNAL_OAUTH_SECRET`) или `RS256` (`EXTERNAL_OAUTH_JWKS_URI`).

### 3.2. Схема БД (`packages/chat-api/prisma/schema.prisma`)

- **`User`**: `id`, `provider` (`KEYCLOAK | EXTERNAL`), `oauthSub` (уникальная связка `@@unique([provider, oauthSub])`), `displayName`, `avatarUrl`, `language`, `publicKey`, `encryptedPrivateKey`, `keySalt`, `hasCustomPin`.
- **`Chat`**: `id`, `type` (`PRIVATE | GROUP`), `title`, `avatarUrl`.
- **`ChatMember`**: `chatId`, `userId`, `role` (`OWNER | ADMIN | MEMBER | READONLY`), `encryptedGroupKey`, `lastReadAt`.
- **`Message`**: `id`, `chatId`, `senderId`, `ciphertext`, `iv`, `isEdited`, `createdAt`.
- **`UserDevice`**: `id`, `userId`, `pushToken`, `platform`.

---

## 4. Сквозное шифрование (E2EE)

- Реализовано в `packages/chat-core/src/crypto/crypto.service.ts`.
- При первом входе пользователь настраивает PIN-код (или выбирает авто-вход без PIN: `hasCustomPin = false`, секрет `${user.id}:${user.oauthSub}`).
- Генерируется пара ключей (ECDH + RSA), приватные ключи шифруются PBKDF2 + AES-GCM и сохраняются на сервере (`encryptedPrivateKey`, `keySalt`).
- **Веб (`packages/chat-web`)**: расшифрованные `CryptoKey` (`extractable: false`) кэшируются в `IndexedDB` (`enterprise-chat-keystore`). При обновлении страницы (F5) PIN не запрашивается; при нажатии «Выйти» или «Заблокировать» ключи из `IndexedDB` удаляются.
- **Мобильный клиент (`packages/chat-mobile`)**: ключи сохраняются в `expo-secure-store`.

---

## 5. Сборка и ключевые команды

### Backend (`chat-api`)

```bash
docker compose -f docker-compose.dev.yml up -d --build chat-api
```

### Web (`chat-web`)

- `vite.config.ts` использует `envDir: "../../"` (читает корневой `.env`) и собирает два входа:
  1. `index.html` (автономный режим, монтируется в `#chat-standalone-root`).
  2. `chat-widget.js` + `assets/style.css` (виджет для встраивания через `window.EnterpriseChat.mount`).
- Команда сборки (статика сразу раздается Nginx из `./packages/chat-web/dist`):

```bash
npm --prefix packages/chat-web run build
```

### Переменные окружения в корневом `.env` (важные)

- `KEYCLOAK_REALM=chat`, `KEYCLOAK_ISSUER=http://localhost/auth/realms/chat`, `KEYCLOAK_INTERNAL_URL=http://keycloak:8080/auth`
- `KEYCLOAK_BACKEND_CLIENT_ID=chat-backend-client`, `KEYCLOAK_BACKEND_CLIENT_SECRET=...` (роль `manage-users` в `realm-management`)
- `VITE_ACCESS_TOKEN_KEY=chat_kc_access_token`, `VITE_REFRESH_TOKEN_KEY=chat_kc_refresh_token`
- `EXTERNAL_OAUTH_ENABLED=true`, `EXTERNAL_OAUTH_ALG=HS256`, `EXTERNAL_OAUTH_SECRET=...`

---

## 6. Текущий статус и следующие шаги

- **[Готово]** `chat-api`: E2EE, чаты, файлы (S3 presigned), WebSockets, авторизация Keycloak + External OAuth, эндпоинты `/api/auth/register`, `/api/auth/login`, `/api/auth/refresh`.
- **[Готово]** `chat-web`: кастомные экраны входа/регистрации (`KeycloakAuthScreen.tsx` + `styles/auth.css`), выход из аккаунта (`LogOut` в `ChatSidebar.tsx`), работа в автономном режиме и работа внутри главного приложения через `EnterpriseChat.mount`.
- **[В работе]** `chat-mobile` (React Native / Expo SDK 58):
  - Ранее перегенерировали `android/` через `npx expo prebuild --platform android`, из-за чего слетела привязка `:react-native-nitro-modules` (нужна для `react-native-quick-crypto`) и настройки зеркала Maven/таймаутов в `android/build.gradle` и `android/gradle.properties`.
  - **Следующая задача по мобилке**: починить сборку Android APK в `mobile-android-builder` и перевести экран авторизации `chat-mobile` на те же эндпоинты `/api/auth/login` и `/api/auth/register` со стилями в отдельном файле.
