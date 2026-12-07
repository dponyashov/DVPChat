# Этап 1: Сборка React + Vite (index.html + chat-widget.js)
FROM node:22-alpine AS builder
WORKDIR /app

# Копируем package.json для кэширования зависимостей
COPY packages/chat-web/package*.json ./packages/chat-web/
COPY packages/chat-core/package*.json ./packages/chat-core/
COPY packages/chat-web/package*.json ./packages/chat-web/

RUN npm --prefix packages/chat-core ci
RUN npm --prefix packages/chat-web ci
RUN npm --prefix packages/chat-web ci

# Копируем исходники chat-core и chat-web
COPY packages/chat-core ./packages/chat-core
COPY packages/chat-web ./packages/chat-web

# Собираем production-бандл (без зависимости от dev .env)
ENV NODE_ENV=production
RUN npm --prefix packages/chat-web run build

# Этап 2: Финальный образ Nginx со встроенной статикой
FROM nginx:alpine
COPY nginx/nginx.embedded.conf /etc/nginx/nginx.conf
COPY --from=builder /app/packages/chat-web/dist /usr/share/nginx/html
RUN chmod -R 777 /var/cache/nginx /var/log/nginx /tmp
EXPOSE 80
ENTRYPOINT []
# Команда для запуска Nginx при старте контейнера
CMD ["nginx", "-g", "daemon off;"]