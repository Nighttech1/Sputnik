#!/bin/bash
# =============================================================================
# Шаги 13–20 плана: UFW, fail2ban, Docker, контейнер Спутник.
# Запускать на сервере под root или под infinity с sudo.
# Шаг 12 (ужесточение SSH) предполагается уже выполненным.
# =============================================================================
set -e

# --------------- КОНФИГУРАЦИЯ ---------------
INFINITY_USER="${INFINITY_USER:-infinity}"     # Пользователь для деплоя (не root)
DATA_DIR="${DATA_DIR:-/var/lib/sputnik}"       # Каталог данных
API_PORT="${API_PORT:-83}"                     # Порт API в контейнере (nginx → 127.0.0.1:83)
APP_DIR="${APP_DIR:-/home/$INFINITY_USER/Sputnik}"  # Путь к коду бэкенда (папка Sputnik)
CONTAINER_NAME="${CONTAINER_NAME:-cortana-memory}"
DOCKER_IMAGE="${DOCKER_IMAGE:-cortana-memory-api}"
# Путь БД ВНУТРИ контейнера должен совпадать с SPUTNIK_DB_PATH в .env
CONTAINER_DB_PATH="${CONTAINER_DB_PATH:-/root/infinity/sputnik_data.db}"
UFW_ALLOW_PORTS="${UFW_ALLOW_PORTS:-22 80 443}"
DO_DOCKER_BUILD_AND_RUN="${DO_DOCKER_BUILD_AND_RUN:-1}"
MIN_DB_BYTES="${MIN_DB_BYTES:-1000000}"         # отказ recreate при крошечной/пустой БД
# --------------- Конец конфигурации ---------------

echo "[setup-sputnik-server-secure] Шаги 13–20. INFINITY_USER=$INFINITY_USER DATA_DIR=$DATA_DIR"

if [ "$(id -u)" -ne 0 ]; then
  echo "Запускай под root или с sudo: sudo bash $0"
  exit 1
fi

# --- Шаг 13: UFW ---
echo "[13/7] UFW..."
apt-get install -y -qq ufw
for p in $UFW_ALLOW_PORTS; do
  ufw allow "$p"/tcp
done
ufw --force enable

# --- Шаг 14: fail2ban ---
echo "[14/7] Fail2ban..."
apt-get install -y -qq fail2ban
systemctl enable fail2ban 2>/dev/null || true
systemctl start fail2ban 2>/dev/null || true

# --- Шаг 16: Docker ---
echo "[16/7] Docker..."
apt-get install -y -qq docker.io
usermod -aG docker "$INFINITY_USER"
systemctl enable docker
systemctl start docker

# --- Шаг 17: каталоги данных ---
echo "[17/7] Каталоги $DATA_DIR..."
mkdir -p "$DATA_DIR/memory_storage"
chown -R "$INFINITY_USER:$INFINITY_USER" "$DATA_DIR"

# --- Шаги 18–20: сборка и запуск контейнера ---
# ОБЯЗАТЕЛЬНО оба тома: memory_storage + sputnik_data.db. Не монтировать «новый» пустой файл.
if [ "$DO_DOCKER_BUILD_AND_RUN" = "1" ] && [ -d "$APP_DIR" ] && [ -f "$APP_DIR/Dockerfile" ]; then
  echo "[18–20/7] Сборка и запуск контейнера из $APP_DIR..."
  HOST_DB="$DATA_DIR/sputnik_data.db"
  if [ -f "$HOST_DB" ]; then
    db_sz=$(stat -c%s "$HOST_DB" 2>/dev/null || echo 0)
    if [ "$db_sz" -lt "$MIN_DB_BYTES" ]; then
      echo "  REFUSE: $HOST_DB слишком мал ($db_sz bytes). Не поднимаем контейнер на пустой БД (см. C-120/C-141)."
      exit 2
    fi
  else
    echo "  Внимание: $HOST_DB ещё нет — будет создан при первом старте. Для prod сначала восстановите бэкап."
  fi
  if [ -f "$APP_DIR/.env" ] || [ -f "$DATA_DIR/cortana-memory.env" ]; then
    ENV_FILE="$APP_DIR/.env"
    [ -f "$DATA_DIR/cortana-memory.env" ] && ENV_FILE="$DATA_DIR/cortana-memory.env"
    docker stop "$CONTAINER_NAME" 2>/dev/null || true
    docker rm "$CONTAINER_NAME" 2>/dev/null || true
    docker build -t "$DOCKER_IMAGE" "$APP_DIR"
    docker run -d \
      --name "$CONTAINER_NAME" \
      -p "$API_PORT:$API_PORT" \
      -v "$DATA_DIR/memory_storage:/app/memory_storage" \
      -v "$HOST_DB:$CONTAINER_DB_PATH" \
      --env-file "$ENV_FILE" \
      --restart unless-stopped \
      --health-cmd="curl -fsS http://127.0.0.1:${API_PORT}/health >/dev/null || exit 1" \
      --health-interval=30s \
      --health-timeout=5s \
      --health-retries=3 \
      --health-start-period=20s \
      "$DOCKER_IMAGE"
    echo "  Контейнер $CONTAINER_NAME запущен на порту $API_PORT (оба тома + healthcheck)."
  else
    echo "  Файл .env не найден ($APP_DIR/.env или $DATA_DIR/cortana-memory.env)."
  fi
else
  echo "[18–20/7] Пропуск Docker: DO_DOCKER_BUILD_AND_RUN=$DO_DOCKER_BUILD_AND_RUN или нет $APP_DIR/Dockerfile."
  if [ ! -d "$APP_DIR" ]; then
    echo "  Скопируй код бэкенда в $APP_DIR, создай .env, затем запусти скрипт с DO_DOCKER_BUILD_AND_RUN=1 или выполни шаги 18–20 вручную."
  fi
fi

echo ""
echo "[Готово] Шаги 13–20 выполнены. Дальше: восстановление данных (21), nginx+SSL (22), фаза E."
