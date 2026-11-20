#!/bin/bash
# Настройка backend и базы данных на сервере в /root/Sputnik
# Запускать на сервере. Ожидается: backend уже скопирован в /root/Sputnik/backend
# Использование: cd /root/Sputnik && bash setup-server-backend.sh
# (или скопировать этот скрипт на сервер в /root/Sputnik/ и запустить оттуда)

set -e
ROOT="/root/Sputnik"
BACKEND="${ROOT}/backend"

if [ ! -d "$BACKEND" ]; then
  echo "Папка $BACKEND не найдена. Сначала скопируй backend на сервер (см. SERVER_SETUP_4.2.5.md)."
  exit 1
fi

cd "$BACKEND"

if [ ! -f .env ]; then
  if [ -f env.example ]; then
    cp env.example .env
    # Подставить пути под /root/Sputnik и Memory
    sed -i "s|MEMORY_STORAGE_PATH=.*|MEMORY_STORAGE_PATH=${ROOT}/Memory|" .env
    sed -i "s|SPUTNIK_DB_PATH=.*|SPUTNIK_DB_PATH=${ROOT}/sputnik_data.db|" .env
    echo "Создан .env (проверь API_PASSWORD: nano $BACKEND/.env)"
  else
    echo "Нет env.example. Создай .env вручную (см. SERVER_SETUP_4.2.5.md)."
    exit 1
  fi
else
  echo ".env уже есть, не перезаписываю."
fi

npm install
echo "Зависимости установлены. Запуск: cd $BACKEND && node server.js"
echo "Или: pm2 start server.js --name sputnik-api"
