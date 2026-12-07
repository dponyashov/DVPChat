chmod +x build-release.sh
./build-release.sh

# 1. Выпускаем сертификат через standalone-режим Certbot (пока порт 80 свободен)
docker compose -f docker-compose.standalone.yml run --rm -p 80:80 certbot \
  certonly --standalone \
  --cert-name chat-domain \
  --email admin@your-domain.ru \
  --agree-tos --no-eff-email \
  -d chat.your-domain.ru

# 2. Запускаем весь стек по HTTPS
docker compose -f docker-compose.standalone.yml up -d