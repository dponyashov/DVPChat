# Project Context: DVPChat (Enterprise E2EE Messenger, v1.0.0)

## 1. Общее описание

Корпоративный мессенджер со сквозным шифрованием (E2EE), спроектированный для двух сценариев эксплуатации:

1. **Standalone (Автономный сервер в интернете по HTTPS)**: самостоятельное веб/мобильное приложение с регистрацией и входом через Keycloak (`realm: chat`) с кастомными формами UI, автоматическим выпуском/продлением SSL через Certbot (`docker-compose.standalone.yml`).
2. **Embedded (Встраиваемый виджет в закрытом контуре)**: работа внутри «главного приложения» (`window.EnterpriseChat.mount`) по чистому HTTP в локальной сети (`10.14.24.51:5555` + порт шлюза чата `5175`) без Keycloak и без сборки контейнеров на сервере — поставка в виде готовых Docker-образов (`.tar.gz`) + `.env` + `docker-compose.embedded.yml`.

---

## 2. Структура монорепозитория

```text
DVPChat/
├── AI_CONTEXT.md                  # Актуальный контекст проекта для AI-ассистента
├── prisma-migration.md            # Пошаговый регламент создания и накатки миграций БД при обновлениях
├── build-release.sh               # Скрипт сборки и упаковки релизных Docker-образов в tar.gz (v1.0.0)
├── docker-compose.dev.yml         # Dev-инфраструктура (PostgreSQL 17, Redis 7, SeaweedFS, Keycloak, Nginx, mobile-android-builder)
├── docker-compose.embedded.yml    # Production-стек для закрытого сервера (без Keycloak, только готовые image:)
├── docker-compose.standalone.yml  # Production-стек для публичного сервера (Keycloak + Nginx HTTPS + Certbot)
├── .env / .env.example            # Переменные окружения для dev/standalone
├── .env.embedded.example          # Шаблон переменных окружения для изолированного сервера (Embedded)
├── nginx/
│   ├── nginx.conf                 # Reverse-proxy для dev (включая /auth/, CORS для S3 и Cache-Control: no-store)
│   ├── nginx.embedded.conf        # Reverse-proxy для embedded-образа (без /auth/, pid в /tmp)
│   └── nginx.standalone.conf      # Reverse-proxy для standalone-образа (HTTPS 443 + HTTP 80 Certbot + /auth/)
└── packages/
    ├── chat-api/                  # Backend: NestJS + Prisma + PostgreSQL 17 + Redis + Socket.IO + S3 (Presigned URLs)
    ├── chat-core/                 # Общая логика: E2EE (Web Crypto + pure-JS HTTP fallback) и i18n (ru.json, en.json)
    ├── chat-web/                  # Frontend: React + TS + Vite (SPA + widget-бандл chat-widget.js) + multi-stage Dockerfile
    │   └── src/components/
    │       ├── chat/              # MessageList.tsx, date.utils.ts
    │       ├── input/             # InputContextBanner.tsx, EmojiPickerPopover.tsx, input.types.ts
    │       └── message/           # MessageActionsBar.tsx, MessageReactionsBar.tsx, useDecryptedMessage.ts, message.types.ts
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
  - Виджет монтируется через `window.EnterpriseChat.mount(container, { apiUrl, getAccessToken })` с параметром сброса кэша `?v=${WIDGET_CACHE_BUSTER}`.
  - В родительском компоненте ERP (`ChatPage.tsx` / `CorporateChat.tsx`) токен из Redux передаётся через `tokenRef` + `useCallback`, а рендер виджета откладывается до появления `accessToken` (`if (!accessToken) return ...`).
  - Токен главного приложения проверяется в `MultiOAuthService` по `HS256` (`EXTERNAL_OAUTH_SECRET`, `EXTERNAL_OAUTH_SECRET_BASE64=true` для Base64-секретов Spring Boot).

### 3.2. База данных (`PostgreSQL 17` + `Prisma`)

- Используется образ `postgres:17-alpine` (совместим с инфраструктурой основного приложения).
- Схема в `packages/chat-api/prisma/schema.prisma`, кастомный путь генерации клиента: `output = "../src/generated/prisma"`.
- **Миграции**: хранятся в `packages/chat-api/prisma/migrations/` (включая `init` и `add_reactions_and_delete` + `migration_lock.toml` для `postgresql`). Регламент в `prisma-migration.md`.
- В `packages/chat-api/Dockerfile`:
  - На этапе сборки `src/generated/*` копируется в `dist/generated/` (с созданием алиаса `client.js -> index.js`).
  - При старте контейнера автоматически выполняется `./node_modules/.bin/prisma migrate deploy && node dist/main`.
- Модели: `User`, `Chat`, `ChatMember`, `Message` (включая `isEdited`, `isDeleted`), `MessageReaction`, `UserDevice`.

## 4. Функционал чата (`v1.0.0`), E2EE и файлы (S3)

- **E2EE + Pure-JS HTTP Fallback (`packages/chat-core/src/crypto/`)**:
  - Реализовано в `crypto.service.ts` + `subtle-fallback.ts` (`getSubtle()`, `isAnyCryptoKey()`, `FallbackCryptoKey` без parameter properties из-за `erasableSyntaxOnly: true`).
  - На HTTPS / localhost используется нативный `window.crypto.subtle`; на незащищённом HTTP в локальной сети (`http://10.14.24.51:5555`) автоматически включается совместимый по JWK/AES-GCM pure-JS фолбэк (`@noble/curves/nist.js`, `@noble/ciphers/aes.js`, `@noble/hashes`, `node-forge`).
  - Расшифрованные ключи кэшируются в `IndexedDB` (`enterprise-chat-keystore`), удаляются при выходе (`LogOut`) или блокировке.
- **Декомпозиция UI (`packages/chat-web/src/components/`)**:
  - **`message/`**: `MessageBubble.tsx` декомпозирован на `message.types.ts`, `useDecryptedMessage.ts` (расшифровка текста, вложений, цитат и пересланных медиа), `MessageActionsBar.tsx` и `MessageReactionsBar.tsx`.
  - **`input/`**: `MessageInput.tsx` декомпозирован на `input.types.ts`, `InputContextBanner.tsx` (общий баннер для ответа, пересылки и редактирования) и `EmojiPickerPopover.tsx`.
  - **`chat/`**: `ChatApp.tsx` декомпозирован с выносом ленты в `MessageList.tsx` и форматирования дат в `date.utils.ts`.
- **Возможности сообщений, групп и UX**:
  - **Смайлы и реакции**: пикер эмодзи в `EmojiPickerPopover.tsx` и реакции под сообщениями (`MessageReaction` + WS `message:react` / `message:reactions`, загрузка вместе с историей).
  - **Ответы и цитирование**: `replyTo` хранится внутри зашифрованного JSON-пейлоада сообщения и сохраняется при редактировании текста.
  - **Пересылка сообщений (`ForwardModal.tsx` + `InputContextBanner.tsx`)**: выбор целевого чата и галочки «Показывать автора» открывает целевой чат с плашкой пересылки над полем ввода (`pendingForward` / `forwardedMessage`); допускается отправка как без текста, так и с комментарием отправителя (`text`), при редактировании изменяется только комментарий отправителя без перезаписи тела пересланного сообщения.
  - **Редактирование и удаление сообщений**: WS `message:edit` (`isEdited: true`) и мягкое удаление `message:delete` (`isDeleted: true` с подтверждением `window.confirm`, доступно автору и `OWNER`/`ADMIN` группы).
  - **Управление беседами и участниками в реальном времени**: `ChatGateway.notifyUsersAboutChat` рассылает `chat:added` новым участникам; при удалении группы владельцем (`DELETE /api/chats/:chatId`) `notifyUsersChatDeleted` рассылает `chat:deleted` в комнату группы и персональные комнаты участников. В `GroupSettingsModal.tsx` доступно редактирование названия группы, загрузка и очистка аватарки группы (`OWNER`/`ADMIN`) и удаление группы (`OWNER`).
  - **Умная лента, разделители дат и пагинация (`10 + 10`)**: `GET /api/chats/:chatId/messages?direction=around_unread&limit=10` загружает 10 последних прочитанных и 10 первых непрочитанных сообщений, отображает центрированные разделители по датам (`.ec-date-divider`: «Сегодня», «Вчера», дата) и разделитель «Непрочитанные сообщения» (`.ec-unread-divider`), прокручивает к первому непрочитанному (включая F5) и догружает сообщения при скролле вверх (`direction=older`) и вниз (`direction=newer`).
  - **Уведомления и медиа**: синтезатор звуковых оповещений (Web Audio API) + системные `Notification` при новых сообщениях и добавлении в беседу с кнопкой отключения уведомлений по каждому чату (`Bell`/`BellOff` в `ChatHeader.tsx`, `ec_muted_chats`); просмотр любых картинок из чата и аватарок в полноэкранном лайтбоксе (`ImageLightboxHost`); очистка аватарки пользователя и выбор размера шрифта (`--ec-msg-font-size`: `13px`, `14.5px`, `16.5px`) в `ProfileSettingsPanel.tsx`; сохранение активного чата (`ec_active_chat_id`) и черновиков (`ec_draft_${chatId}`) в `localStorage`.
- **S3 / SeaweedFS (`/chat-attachments/`)**:
  - Прямая загрузка/скачивание из браузера по Presigned URL; во всех `nginx*.conf` настроена обработка `OPTIONS` и CORS для `PUT`/`GET`.

---

## 5. Сборка и деплой (версия `1.0.0`)

### 5.1. Локальная разработка (`docker-compose.dev.yml`)

```bash
rm -rf packages/chat-web/dist/* && npm --prefix packages/chat-web run build
docker compose -f docker-compose.dev.yml up -d --build chat-api
```

### 5.2. Релиз для закрытого контура (`docker-compose.embedded.yml`, версия `1.0.0`)

```bash
./build-release.sh
# На сервере (10.14.24.51, порт CHAT_HTTP_PORT=5175):
docker load -i dvpchat-images-1.0.0.tar.gz
docker compose -f docker-compose.embedded.yml up -d
```

_Примечания_: в `.env` обязательны заглушки `KEYCLOAK_ISSUER`, `KEYCLOAK_JWKS_URI` и `S3_BUCKET`; для `chat-gateway` задано `security_opt: ["seccomp=unconfined"]`.

### 5.3. Релиз для открытого сервера с HTTPS (`docker-compose.standalone.yml`, версия `1.0.0`)

```bash
docker build -t dvpchat-api:1.0.0 -f packages/chat-api/Dockerfile ./packages/chat-api
docker build --build-arg NGINX_CONF=nginx/nginx.standalone.conf -t dvpchat-standalone-gateway:1.0.0 -f packages/chat-web/Dockerfile .
# На сервере: выпуск сертификата Certbot и запуск стека по HTTPS (443)
docker compose -f docker-compose.standalone.yml run --rm -p 80:80 certbot certonly --standalone --cert-name chat-domain --email admin@domain.ru --agree-tos --no-eff-email -d chat.domain.ru
docker compose -f docker-compose.standalone.yml up -d
```

---

## 6. Текущий статус и дальнейшие задачи

- **[Готово]** `chat-api` + `chat-core` + `chat-web` (`v1.0.0`): полный функционал E2EE-мессенджера (реакции, цитаты, пересылка через контекстный баннер ввода с автором/без и комментарием, редактирование, удаление, удаление групп, умная лента `10+10` с разделителями дат и непрочитанных, звуковые/системные уведомления с mute, лайтбокс изображений, декомпозиция UI-компонентов, автомиграции PostgreSQL 17, pure-JS HTTP крипто-фолбэк, сборка образов для `embedded` и `standalone` HTTPS).
- **[В очереди]** `chat-mobile` (React Native / Expo SDK 58): восстановить сборку Android APK после `expo prebuild` (`:react-native-nitro-modules` + Maven mirror), перенести кастомные экраны входа/регистрации (`/api/auth/login`, `/api/auth/register`) и поддержку новых функций сообщений (`v1.0.0`).
