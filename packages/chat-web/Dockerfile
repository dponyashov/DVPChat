# Этап 1: Сборка React + Vite
FROM node:22-alpine AS builder
WORKDIR /app

COPY packages/chat-core/package*.json ./packages/chat-core/
COPY packages/chat-web/package*.json ./packages/chat-web/
RUN npm --prefix packages/chat-core ci
RUN npm --prefix packages/chat-web ci

COPY packages/chat-core ./packages/chat-core
COPY packages/chat-web ./packages/chat-web

ENV NODE_ENV=production
RUN npm --prefix packages/chat-web run build

# Этап 2: Финальный образ Nginx
FROM nginx:alpine
ARG NGINX_CONF=nginx/nginx.embedded.conf
COPY ${NGINX_CONF} /etc/nginx/nginx.conf
COPY --from=builder /app/packages/chat-web/dist /usr/share/nginx/html
RUN chmod -R 777 /var/cache/nginx /var/log/nginx /tmp
EXPOSE 80
ENTRYPOINT []
CMD ["nginx", "-g", "daemon off;"]
