# Project Context: DVPChat (Enterprise E2EE Messenger)

## 1. Общее описание

Корпоративный мессенджер со сквозным шифрованием (E2EE), спроектированный для двух сценариев эксплуатации:

1. **Standalone (Автономный сервер в интернете)**: работа как самостоятельное веб/мобильное приложение с регистрацией и входом пользователей через Keycloak (`realm: chat`) с использованием кастомных форм UI.
2. **Embedded (Встраиваемый виджет в закрытом контуре)**: работа внутри «главного приложения» (`window.EnterpriseChat.mount`) без Keycloak и без сборки контейнеров на сервере — поставка в виде готовых Docker-образов (`.tar.gz`) + `.env` + `docker-compose.embedded.yml` (порт `5175`).

---

## 2. Структура монорепозитория

```text
DVPChat/
├── AI_CONTEXT.md                  # Актуальный контекст проекта для AI-ассистента
├── docker-compose.dev.yml         # Dev-инфраструктура (включая Keycloak и mobile-android-builder)
├── docker-compose.embedded.yml    # Production-стек для закрытого сервера (без Keycloak, только готовые image:)
├── .env / .env.example            # Переменные окружения (DB, Redis, S3, Keycloak, External OAuth, VITE_*, EXPO_PUBLIC_*)
├── nginx/
│   ├── nginx.conf                 # Reverse-proxy для dev/standalone (включая /auth/ -> Keycloak)
│   └── nginx.embedded.conf        # Reverse-proxy для embedded-образа (без /auth/, статика вшита в образ)
└── packages/
    ├── chat-api/                  # Backend: NestJS + Prisma + PostgreSQL + Redis + Socket.IO + S3 (Presigned URLs)
    ├── chat-core/                 # Общая логика: Web Crypto E2EE (ECDH P-256 + RSA-OAEP + AES-GCM) и i18n (ru.json, en.json)
    ├── chat-web/                  # Frontend: React + TS + Vite (SPA + widget-бандл chat-widget.js) + multi-stage Dockerfile
    └── chat-mobile/               # Mobile: React Native + Expo SDK 58 (в процессе стабилизации сборки Android)
```

---

## 3. Архитектура авторизации и пользователей

### 3.1. Провайдеры (`AuthProvider` в Prisma)

- **`KEYCLOAK`** (Standalone-режим):
  - Кастомный UI входа/регистрации (`packages/chat-web/src/components/KeycloakAuthScreen.tsx` + `src/styles/auth.css`).
  - Бэкенд-прокси `KeycloakAuthController` (`packages/chat-api/src/auth/keycloak-auth.controller.ts`):
    - `POST /api/auth/register` (`{ email, password, displayName }`): делит `displayName` по пробелу на `firstName` и `lastName` (для соответствия User Profile в Keycloak 24), задаёт `requiredActions: []`, создаёт пользователя через Admin REST API (`chat-backend-client` с ролью `manage-users`) и сразу возвращает токены.
    - `POST /api/auth/login` (`{ email, password }`): аутентификация через `grant_type=password`.
    - `POST /api/auth/refresh` (`{ refreshToken }`): обновление `accessToken`.
  - `MultiOAuthService` принимает токены Keycloak с обоими `iss`: публичным (`KEYCLOAK_ISSUER`) и внутренним (`http://keycloak:8080/auth/realms/chat`).
- **`EXTERNAL`** (Embedded-режим внутри главного приложения):
  - Виджет монтируется через `window.EnterpriseChat.mount(container, { apiUrl, getAccessToken })`.
  - Токен главного приложения проверяется в `MultiOAuthService` по `HS256` (`EXTERNAL_OAUTH_SECRET`) или `RS256` (`EXTERNAL_OAUTH_JWKS_URI`).

### 3.2. Схема БД (`packages/chat-api/prisma/schema.prisma`)

- **`User`**: `id`, `provider` (`KEYCLOAK | EXTERNAL`), `oauthSub` (`@@unique([provider, oauthSub])`), `displayName`, `avatarUrl`, `language`, `publicKey`, `encryptedPrivateKey`, `keySalt`, `hasCustomPin`.
- **`Chat`**: `id`, `type` (`PRIVATE | GROUP`), `title`, `avatarUrl`.
- **`ChatMember`**: `chatId`, `userId`, `role` (`OWNER | ADMIN | MEMBER | READONLY`), `encryptedGroupKey`, `lastReadAt`.
- **`Message`**: `id`, `chatId`, `senderId`, `ciphertext`, `iv`, `isEdited`, `createdAt`.
- **`UserDevice`**: `id`, `userId`, `pushToken`, `platform`.

---

## 4. Сквозное шифрование (E2EE) и файлы (S3)

- **E2EE (`packages/chat-core/src/crypto/crypto.service.ts`)**:
  - Пара ключей ECDH P-256 + RSA-OAEP генерируется на клиенте и шифруется PIN-кодом (или автоматически по `${user.id}:${user.oauthSub}`, если `hasCustomPin = false`).
  - В вебе расшифрованные `CryptoKey` (`extractable: false`) кэшируются в `IndexedDB` (`enterprise-chat-keystore`). При перезагрузке страницы (F5) PIN не запрашивается; при нажатии «Выйти» (`LogOut` в `ChatSidebar.tsx`) или «Заблокировать» ключи из `IndexedDB` удаляются.
- **S3 / SeaweedFS (`/chat-attachments/`)**:
  - Загрузка аватарок и вложений идёт напрямую из браузера по Presigned URL от `chat-api`.
  - `S3_PUBLIC_ENDPOINT` в `.env` должен точно совпадать с внешним адресом и портом шлюза чата (например, `http://localhost:5175` или IP сервера `:5175`), чтобы совпадала подпись `Host`.
  - В `nginx.conf` и `nginx.embedded.conf` в блоке `location /chat-attachments/` настроена обработка preflight-запросов `OPTIONS` и заголовки `Access-Control-Allow-Origin: *` для `PUT`/`GET`.

---

## 5. Сборка и деплой

### 5.1. Локальная разработка (`docker-compose.dev.yml`)

```bash
# Сборка фронтенда (результат в packages/chat-web/dist монтируется в nginx)
npm --prefix packages/chat-web run build

# Пересборка и запуск бэкенда / инфраструктуры
docker compose -f docker-compose.dev.yml up -d --build chat-api
```

### 5.2. Упаковка образов для офлайн-сервера (`docker-compose.embedded.yml`)

```bash
# 1. Сборка образов API и Gateway (Nginx + встроенный dist chat-web)
docker build -t dvpchat-api:1.0.0 -f packages/chat-api/Dockerfile ./packages/chat-api
docker build -t dvpchat-gateway:1.0.0 -f packages/chat-web/Dockerfile .

# 2. Выгрузка всех 5 образов в архив для переноса на закрытый сервер
docker save \
  dvpchat-api:1.0.0 \
  dvpchat-gateway:1.0.0 \
  postgres:16-alpine \
  redis:7-alpine \
  chrislusf/seaweedfs:latest \
  | gzip > dvpchat-embedded-images.tar.gz

# 3. На целевом сервере (порт по умолчанию CHAT_HTTP_PORT=5175):
docker load -i dvpchat-embedded-images.tar.gz
docker compose -f docker-compose.embedded.yml up -d
```

---

## 6. Текущий статус и дальнейшие задачи

- **[Готово]** `chat-api`: E2EE, чаты, файлы S3, WebSockets, авторизация Keycloak + External OAuth, эндпоинты `/api/auth/register`, `/api/auth/login`, `/api/auth/refresh`.
- **[Готово]** `chat-web`: кастомные формы входа/регистрации, выход из аккаунта, работа в Standalone-режиме и встраивание в главное приложение через `window.EnterpriseChat.mount`, загрузка аватарок/файлов на порту `5175`.
- **[Готово]** `Embedded Deploy`: подготовлены `packages/chat-web/Dockerfile`, `nginx/nginx.embedded.conf` и `docker-compose.embedded.yml` для развёртывания без интернета и без Keycloak.
- **[В очереди]** `chat-mobile` (React Native / Expo SDK 58): вернуть `:react-native-nitro-modules` и настройки Maven-зеркала/таймаутов после `expo prebuild`, перевести экран авторизации на эндпоинты `/api/auth/login` и `/api/auth/register` со стилями в отдельном файле.
