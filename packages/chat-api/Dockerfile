# --- Этап 1: Сборка ---
FROM node:22-alpine AS builder
WORKDIR /app

RUN apk add --no-cache openssl

COPY package*.json ./
COPY prisma ./prisma/

RUN npm ci

COPY . .

# Генерируем Prisma Client, собираем NestJS и переносим бинарники/модули Prisma в dist/generated
RUN npx prisma generate
RUN npm run build
RUN mkdir -p dist/generated && cp -r src/generated/* dist/generated/ && \
    [ -f dist/generated/prisma/client.js ] || echo "module.exports = require('./index.js');" > dist/generated/prisma/client.js

# --- Этап 2: Production образ ---
FROM node:22-alpine AS runner
WORKDIR /app

RUN apk add --no-cache openssl

ENV NODE_ENV=production

COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma

EXPOSE 3000

# Автоматически применяем все новые миграции перед запуском сервера
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && node dist/main"]
