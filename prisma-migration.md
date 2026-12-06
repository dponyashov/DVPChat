# Регламент работы с миграциями базы данных (Prisma + PostgreSQL 17)

В проекте настроено автоматическое применение миграций при запуске контейнера `chat-api` (`./node_modules/.bin/prisma migrate deploy && node dist/main`). Это означает, что на целевом сервере (в том числе без доступа в интернет) не нужно выполнять никаких ручных SQL-команд при выкатке обновлений.

---

## 1. Подготовка перед созданием миграции (на машине разработчика)

1. Убедитесь, что локальный контейнер PostgreSQL 17 запущен и проброшен на порт `127.0.0.1:5432`:
   ```bash
   docker compose -f docker-compose.dev.yml up -d postgres
   ```
2. Проверьте, что в `packages/chat-api/.env` указан актуальный адрес локальной базы (или передавайте переменную `DATABASE_URL` напрямую перед командой):
   ```env
   DATABASE_URL="postgresql://chat_user:super_secret_pg_password@127.0.0.1:5432/chat_db?schema=public"
   ```

---

## 2. Создание новой миграции при изменении `schema.prisma`

Когда вы добавили новую таблицу, поле или индекс в `packages/chat-api/prisma/schema.prisma`:

1. Перейдите в папку `packages/chat-api` и создайте миграцию с понятным именем (например, `add_message_reactions`):

   ```bash
   cd packages/chat-api

   DATABASE_URL="postgresql://chat_user:super_secret_pg_password@127.0.0.1:5432/chat_db?schema=public" \
   npx prisma migrate dev --name add_message_reactions
   ```

2. **Что сделает эта команда:**
   - Сравнит текущую схему в БД с изменённым файлом `schema.prisma`.
   - Сгенерирует новый SQL-файл в `packages/chat-api/prisma/migrations/<YYYYMMDDHHMMSS>_add_message_reactions/migration.sql`.
   - Применит её к вашей локальной dev-базе и обновит Prisma Client в `src/generated/prisma`.
3. **Обязательно проверьте сгенерированный `migration.sql`**, чтобы убедиться, что там нет деструктивных операций (`DROP TABLE` / `DROP COLUMN`), если вы не планировали удалять данные.
4. **Закоммитьте в Git** всю папку `packages/chat-api/prisma/migrations/` (никогда не удаляйте старые папки миграций и файл `migration_lock.toml`).

---

## 3. Сборка обновлённого Docker-образа и выкатка на сервер

1. Вернитесь в корень репозитория (`DVPChat`) и соберите новую версию образа `dvpchat-api` (увеличьте тег версии, например, с `1.0.0` на `1.0.1`):
   ```bash
   docker build -t dvpchat-api:1.0.1 -f packages/chat-api/Dockerfile ./packages/chat-api
   ```
2. Сохраните обновлённый образ в архив для переноса на закрытый сервер:
   ```bash
   docker save dvpchat-api:1.0.1 | gzip > dvpchat-api-1.0.1.tar.gz
   ```
3. На целевом сервере:
   - Загрузите образ:
     ```bash
     docker load -i dvpchat-api-1.0.1.tar.gz
     ```
   - Обновите версию тега `image: dvpchat-api:1.0.1` в `docker-compose.embedded.yml`.
   - Перезапустите сервис:
     ```bash
     docker compose -f docker-compose.embedded.yml up -d chat-api
     ```
4. Проверьте логи, чтобы убедиться, что миграция применилась успешно:
   ```bash
   docker compose -f docker-compose.embedded.yml logs --tail=30 chat-api
   ```
   В логах должна появиться строка: `1 migration found in prisma/migrations ... Applying migration ...`.

---

## 4. Частые ситуации и решение проблем

- **Нужно добавить новое обязательное (`NOT NULL`) поле в таблицу, где уже есть записи на сервере:**
  - Укажите в `schema.prisma` значение по умолчанию (`@default(...)`), иначе PostgreSQL отклонит миграцию на непустой таблице.
- **Ошибка `Drift detected` на локальной машине разработчика:**
  - Возникает, если локальная БД менялась через `prisma db push` в обход миграций. На dev-машине решается сбросом локальной базы (данные в ней будут удалены):
    ```bash
    DATABASE_URL="postgresql://chat_user:super_secret_pg_password@127.0.0.1:5432/chat_db?schema=public" \
    npx prisma migrate reset --force
    ```
  - _Внимание: никогда не выполняйте `migrate reset` на production-сервере._
