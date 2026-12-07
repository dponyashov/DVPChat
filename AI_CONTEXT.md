# Project Context: DVPChat (Enterprise E2EE Messenger)

## 1. Общее описание

Корпоративный мессенджер со сквозным шифрованием (E2EE), спроектированный для двух сценариев эксплуатации:

1. **Standalone (Автономный сервер в интернете)**: самостоятельное веб/мобильное приложение с регистрацией и входом пользователей через Keycloak (`realm: chat`) с использованием кастомных форм UI.
2. **Embedded (Встраиваемый виджет в закрытом контуре)**: работа внутри «главного приложения» (`window.EnterpriseChat.mount`) по чистому HTTP в локальной сети (`10.14.24.51:5555` + порт шлюза чата `5175`) без Keycloak и без сборки контейнеров на сервере — поставка в виде готовых Docker-образов (`.tar.gz`) + `.env` + `docker-compose.embedded.yml`.

---

## 2. Структура монорепозитория

```text
DVPChat/
├── AI_CONTEXT.md                  # Актуальный контекст проекта для AI-ассистента
├── prisma-migration.md            # Пошаговый регламент создания и накатки миграций БД при обновлениях
├── docker-compose.dev.yml         # Dev-инфраструктура (PostgreSQL 17, Redis 7, SeaweedFS, Keycloak, Nginx, mobile-android-builder)
├── docker-compose.embedded.yml    # Production-стек для закрытого сервера (без Keycloak, только готовые image:)
├── .env / .env.example            # Переменные окружения для dev/standalone
├── .env.embedded.example          # Шаблон переменных окружения для изолированного сервера (Embedded)
├── nginx/
│   ├── nginx.conf                 # Reverse-proxy для dev/standalone (включая /auth/ -> Keycloak и CORS для S3)
│   └── nginx.embedded.conf        # Reverse-proxy для embedded-образа (без /auth/, pid в /tmp, статика вшита в образ)
└── packages/
    ├── chat-api/                  # Backend: NestJS + Prisma + PostgreSQL 17 + Redis + Socket.IO + S3 (Presigned URLs)
    ├── chat-core/                 # Общая логика: E2EE (Web Crypto + pure-JS HTTP fallback) и i18n (ru.json, en.json)
    ├── chat-web/                  # Frontend: React + TS + Vite (SPA + widget-бандл chat-widget.js) + multi-stage Dockerfile
    └── chat-mobile/               # Mobile: React Native + Expo SDK 58 (в очереди на доработку Android-сборки)
```

---

## 3. Архитектура авторизации и пользователей

### 3.1. Провайдеры (`AuthProvider` в Prisma)

- **`KEYCLOAK`** (Standalone-режим):
  - Кастомный UI входа/регистрации (`packages/chat-web/src/components/KeycloakAuthScreen.tsx` + `src/styles/auth.css`).
  - Бэкенд-прокси `KeycloakAuthController` (`packages/chat-api/src/auth/keycloak-auth.controller.ts`):
    - `POST /api/auth/register` (`{ email, password, displayName }`): делит `displayName` по пробелу на `firstName` и `lastName`, задаёт `requiredActions: []`, создаёт пользователя через Admin REST API (`chat-backend-client` с ролью `manage-users`) и возвращает токены.
    - `POST /api/auth/login` (`{ email, password }`): аутентификация через `grant_type=password`.
    - `POST /api/auth/refresh` (`{ refreshToken }`): обновление `accessToken`.
  - `MultiOAuthService` принимает токены Keycloak с обоими `iss`: публичным (`KEYCLOAK_ISSUER`) и внутренним (`http://keycloak:8080/auth/realms/chat`).
- **`EXTERNAL`** (Embedded-режим внутри главного приложения ERP на `10.14.24.51:5555`):
  - Виджет монтируется через `window.EnterpriseChat.mount(container, { apiUrl, getAccessToken })`.
  - В родительском компоненте ERP (`ChatPage.tsx` / `CorporateChat.tsx`) токен из Redux передаётся через `tokenRef` + `useCallback`, а рендер виджета откладывается до появления `accessToken` (`if (!accessToken) return ...`), чтобы исключить отправку `Bearer null` при начальной загрузке.
  - Токен главного приложения проверяется в `MultiOAuthService` по `HS256` (`EXTERNAL_OAUTH_SECRET`, `EXTERNAL_OAUTH_SECRET_BASE64=true` для Base64-секретов Spring Boot).

### 3.2. База данных (`PostgreSQL 17` + `Prisma`)

- Используется образ `postgres:17-alpine` (совместим с инфраструктурой основного приложения).
- Схема в `packages/chat-api/prisma/schema.prisma`, кастомный путь генерации клиента: `output = "../src/generated/prisma"`.
- **Миграции**: хранятся в `packages/chat-api/prisma/migrations/` (включая `migration_lock.toml` для `postgresql`). Подробный регламент описан в `prisma-migration.md`.
- В `packages/chat-api/Dockerfile`:
  - На этапе сборки `src/generated/*` копируется в `dist/generated/` (с созданием алиаса `client.js -> index.js`).
  - При старте контейнера автоматически выполняется `./node_modules/.bin/prisma migrate deploy && node dist/main`.
- Модели: `User`, `Chat`, `ChatMember`, `Message`, `UserDevice`.

---

## 4. Сквозное шифрование (E2EE), UI ленты и файлы (S3)

- **E2EE + Pure-JS HTTP Fallback (`packages/chat-core/src/crypto/`)**:
  - Реализовано в `crypto.service.ts` + `subtle-fallback.ts` (`getSubtle()`, `isAnyCryptoKey()`, `FallbackCryptoKey` без parameter properties из-за `erasableSyntaxOnly: true`).
  - Когда `window.crypto.subtle` доступен (HTTPS / localhost), используется нативный Web Crypto API.
  - Когда чат открыт по незащищённому HTTP во внутренней сети (`http://10.14.24.51:5555`), где браузеры блокируют `crypto.subtle`, автоматически включается 100% совместимый по форматам JWK/AES-GCM pure-JS фолбэк на базе `@noble/curves/nist.js` (`p256.utils.randomSecretKey`), `@noble/ciphers/aes.js`, `@noble/hashes/pbkdf2.js`, `@noble/hashes/sha2.js` и `node-forge` (RSA-OAEP 2048 SHA-256).
  - В вебе расшифрованные ключи кэшируются в `IndexedDB` (`enterprise-chat-keystore`). При F5 PIN не запрашивается; при выходе (`LogOut` в `ChatSidebar.tsx`) или блокировке ключи из `IndexedDB` удаляются.
- **Лента сообщений (`packages/chat-web/src/ChatApp.tsx` + `chat.css`)**:
  - Контейнер `.ec-messages-area` использует `display: flex; flex-direction: column-reverse;` с внутренней flex-обёрткой (`flex-direction: column; margin-top: auto;`), а при смене чата/новом сообщении выставляется `scrollTop = 0`. Это нативно удерживает скролл на последнем сообщении без скачков во всех браузерах (Chrome, Firefox).
- **S3 / SeaweedFS (`/chat-attachments/`)**:
  - Загрузка аватарок и вложений идёт напрямую из браузера по Presigned URL.
  - `S3_PUBLIC_ENDPOINT` в `.env` должен совпадать с внешним адресом и портом шлюза чата (`http://10.14.24.51:5175`), а в `CORS_ORIGINS` указывается адрес основного приложения (`http://10.14.24.51:5555`).
  - В `nginx.conf` и `nginx.embedded.conf` в `location /chat-attachments/` настроена обработка `OPTIONS` и заголовки `Access-Control-Allow-Origin: *` для `PUT`/`GET`.

---

## 5. Сборка и деплой

### 5.1. Локальная разработка (`docker-compose.dev.yml`)

```bash
npm --prefix packages/chat-web run build
docker compose -f docker-compose.dev.yml up -d --build chat-api
```

### 5.2. Упаковка образов для офлайн-сервера (`docker-compose.embedded.yml`)

```bash
# 1. Сборка образов API (со встроенными миграциями Prisma) и Gateway (Nginx + dist chat-web)
docker build -t dvpchat-api:1.0.0 -f packages/chat-api/Dockerfile ./packages/chat-api
docker build -t dvpchat-gateway:1.0.0 -f packages/chat-web/Dockerfile .

# 2. Выгрузка всех 5 образов в единый архив
docker save \
  dvpchat-api:1.0.0 \
  dvpchat-gateway:1.0.0 \
  postgres:17-alpine \
  redis:7-alpine \
  chrislusf/seaweedfs:latest \
  | gzip > dvpchat-embedded-images.tar.gz

# 3. На целевом сервере (10.14.24.51, порт чата CHAT_HTTP_PORT=5175):
docker load -i dvpchat-embedded-images.tar.gz
docker compose -f docker-compose.embedded.yml up -d
```

#### Важные нюансы эксплуатации на закрытом сервере (`docker-compose.embedded.yml`):

1. В `.env` обязательно должны присутствовать переменные `KEYCLOAK_ISSUER`, `KEYCLOAK_JWKS_URI` и `S3_BUCKET` (требуются схемой валидации конфигурации при старте `chat-api`, даже если Keycloak не используется).
2. Для `chat-gateway` (`nginx:alpine`) в `docker-compose.embedded.yml` задано `security_opt: ["seccomp=unconfined"]` (и `pid /tmp/nginx.pid;` в `nginx.embedded.conf`), чтобы избежать блокировки системного вызова `pwrite` на серверах со старой версией Docker/runc.

---

## 6. Текущий статус и дальнейшие задачи

- **[Готово]** `chat-api`: E2EE, чаты, файлы S3, WebSockets, авторизация Keycloak + External OAuth (`HS256` + Base64), автомиграции Prisma на PostgreSQL 17.
- **[Готово]** `chat-core` & `chat-web`: pure-JS HTTP крипто-фолбэк (`subtle-fallback.ts`) для работы по чистому HTTP без настройки клиентских ПК, кастомные формы входа/регистрации, выход из аккаунта, Standalone и Embedded (`EnterpriseChat.mount`), загрузка файлов на порту `5175`, стабильный автоскролл ленты (`column-reverse`).
- **[Готово]** `Embedded Deploy`: `packages/chat-web/Dockerfile`, `nginx/nginx.embedded.conf`, `docker-compose.embedded.yml`, `.env.embedded.example`, `prisma-migration.md`. Проверено в бою на `10.14.24.51:5555` + `10.14.24.51:5175`.
- **[В очереди]** `chat-mobile` (React Native / Expo SDK 58): починить сборку Android APK после `expo prebuild` (`:react-native-nitro-modules` + Maven mirror) и перенести кастомные формы входа/регистрации через `/api/auth/login` и `/api/auth/register`.
