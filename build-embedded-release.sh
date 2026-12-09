#!/usr/bin/env bash
set -e

VERSION="1.0.0"
RELEASE_DIR="releases/embedded/release-embedded-${VERSION}"

echo "=== 1. Проверка миграций Prisma ==="
if [ ! -d "packages/chat-api/prisma/migrations" ]; then
  echo "Ошибка: папка packages/chat-api/prisma/migrations не найдена!"
  exit 1
fi

echo "=== 2. Сборка Docker-образов приложения (${VERSION}) ==="
docker build -t dvpchat-api:${VERSION} -f packages/chat-api/Dockerfile ./packages/chat-api
docker build -t dvpchat-gateway:${VERSION} -f packages/chat-web/Dockerfile .

echo "=== 3. Проверка базовых инфраструктурных образов ==="
# docker pull postgres:17-alpine
# docker pull redis:7-alpine
# docker pull chrislusf/seaweedfs:latest

echo "=== 4. Упаковка образов в tar.gz ==="
rm -rf "${RELEASE_DIR}"
mkdir -p "${RELEASE_DIR}"

# docker save \
#   dvpchat-api:${VERSION} \
#   dvpchat-gateway:${VERSION} \
#   postgres:17-alpine \
#   redis:7-alpine \
#   chrislusf/seaweedfs:latest \
#   | gzip > "${RELEASE_DIR}/dvpchat-images-${VERSION}.tar.gz"

echo "=== 4.1 Выгрузка образов в tar ==="
docker save -o "${RELEASE_DIR}/chat-api.tar" dvpchat-api:${VERSION}
docker save -o "${RELEASE_DIR}/chat-gateway.tar" dvpchat-gateway:${VERSION}

echo "=== 5. Копирование конфигураций в папку релиза ==="
cp docker-compose.embedded.yml "${RELEASE_DIR}/"
cp .env.embedded.example "${RELEASE_DIR}/"

echo "=== Готово! Релиз собран в папке: ${RELEASE_DIR}/ ==="
ls -lh "${RELEASE_DIR}/"