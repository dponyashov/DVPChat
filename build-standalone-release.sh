VERSION="1.0.0"
RELEASE_DIR="releases/standalone/release-standalone-${VERSION}"

# 1. Собираем API и Standalone-шлюз (с nginx.standalone.conf)
docker build -t dvpchat-api:${VERSION} -f packages/chat-api/Dockerfile ./packages/chat-api
docker build \
  --build-arg NGINX_CONF=nginx/nginx.standalone.conf \
  -t dvpchat-standalone-gateway:${VERSION} \
  -f packages/chat-web/Dockerfile .

# 2. Подтягиваем базовые образы (включая Keycloak)
docker pull postgres:17-alpine
docker pull redis:7-alpine
docker pull chrislusf/seaweedfs:latest
docker pull quay.io/keycloak/keycloak:24.0

# 3. Упаковываем все 6 образов в архив
mkdir -p "${RELEASE_DIR}/postgres"
# docker save \
#   dvpchat-api:${VERSION} \
#   dvpchat-standalone-gateway:${VERSION} \
#   postgres:17-alpine \
#   redis:7-alpine \
#   chrislusf/seaweedfs:latest \
#   quay.io/keycloak/keycloak:24.0 \
#   | gzip > "${RELEASE_DIR}/dvpchat-standalone-images-${VERSION}.tar.gz"

docker save -o "${RELEASE_DIR}/chat-api.tar" dvpchat-api:${VERSION}
docker save -o "${RELEASE_DIR}/chat-gateway.tar" dvpchat-gateway:${VERSION}

# 4. Копируем конфиги и init.sql
cp docker-compose.standalone.yml "${RELEASE_DIR}/"
cp docker/postgres/init.sql "${RELEASE_DIR}/postgres/"
cp .env.example "${RELEASE_DIR}/.env.standalone.example"
