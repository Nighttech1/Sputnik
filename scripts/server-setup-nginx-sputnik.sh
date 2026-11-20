#!/bin/bash
# Запускать на сервере (infinity@155.212.187.181) для шага 22: nginx + SSL + каталог для фронта.
# Требуется: домен sputnik.nighttech.ru указывает на этот сервер, порты 80/443 открыты (UFW).

set -e
SITE_ROOT="/var/www/sputnik.nighttech.ru"
DOMAIN="sputnik.nighttech.ru"

echo "=== Установка nginx и certbot (если нет) ==="
sudo apt-get update -qq
sudo apt-get install -y nginx certbot python3-certbot-nginx 2>/dev/null || true

echo "=== Создание каталога для сайта ==="
sudo mkdir -p "$SITE_ROOT"
sudo chown -R "$USER:$USER" "$SITE_ROOT"

echo "=== Временный конфиг nginx только для HTTP (для выдачи сертификата) ==="
sudo tee /etc/nginx/sites-available/sputnik-temp << 'NGX'
server {
    listen 80;
    server_name sputnik.nighttech.ru;
    root /var/www/sputnik.nighttech.ru;
    index index.html;
    location / {
        try_files $uri $uri/ /index.html;
    }
}
NGX
sudo ln -sf /etc/nginx/sites-available/sputnik-temp /etc/nginx/sites-enabled/sputnik-temp 2>/dev/null || true
sudo nginx -t && sudo systemctl reload nginx

echo "=== Получение SSL-сертификата (Let's Encrypt) ==="
sudo certbot --nginx -d sputnik.nighttech.ru --non-interactive --agree-tos --register-unsafely-without-email 2>/dev/null || \
  sudo certbot certonly --webroot -w "$SITE_ROOT" -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email

echo "=== Установка полного конфига (прокси на порт 83, SSL, COOP/COEP) ==="
sudo rm -f /etc/nginx/sites-enabled/sputnik-temp
sudo tee /etc/nginx/sites-available/sputnik.nighttech.ru > /dev/null << 'NGXFULL'
server {
    listen 80;
    server_name sputnik.nighttech.ru;
    return 301 https://$host$request_uri;
}
server {
    listen 443 ssl;
    server_name sputnik.nighttech.ru;
    client_max_body_size 200M;
    ssl_certificate /etc/letsencrypt/live/sputnik.nighttech.ru/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/sputnik.nighttech.ru/privkey.pem;
    root /var/www/sputnik.nighttech.ru;
    index index.html;
    add_header Cross-Origin-Opener-Policy "same-origin" always;
    add_header Cross-Origin-Embedder-Policy "credentialless" always;
    location /api/ {
        proxy_pass http://127.0.0.1:83;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 120s;
        proxy_send_timeout 120s;
        proxy_read_timeout 120s;
    }
    location /health {
        proxy_pass http://127.0.0.1:83;
        proxy_set_header Host $host;
    }
    location ~ \.wasm$ {
        root /var/www/sputnik.nighttech.ru;
        default_type application/wasm;
        add_header Cache-Control "public, max-age=31536000";
    }
    location / {
        try_files $uri $uri/ /index.html;
    }
    location /assets/ {
        add_header Cache-Control "public, max-age=31536000";
    }
}
NGXFULL
sudo ln -sf /etc/nginx/sites-available/sputnik.nighttech.ru /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
echo "Готово. Загрузите фронт в $SITE_ROOT (например через scripts/deploy-web-to-nighttech.ps1)."
