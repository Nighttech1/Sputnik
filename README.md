# Sputnik — Life OS

Начните с [START_HERE_FOR_NEW_AGENT.md](START_HERE_FOR_NEW_AGENT.md), затем прочитайте [правила команды](docs/TEAM_ARCHITECTURE.md) и тикеты C-159/C-160 в Memory/tickets.

## Структура

- apps/sputnik-life-os — текущий React/Vite web-клиент.
- Sputnik шаблон html/backend — Node.js API и SQLite.
- sputnik_flutter — Flutter-клиент.
- cortana_service, cortana_rag — Кортана.
- .cursor, .agents, knowledge, docs — правила команды и материалы.

## Запуск в браузерном окружении разработки

Нужны Node.js 22, Python 3.11+; Flutter SDK устанавливается отдельно.

Backend:

```sh
cd "Sputnik шаблон html/backend"
npm ci
PORT=3099 HOST=127.0.0.1 SPUTNIK_DB_PATH=/tmp/sputnik-dev.db MEMORY_STORAGE_PATH=/tmp/sputnik-dev-memory API_PASSWORD=local-dev-password node server.js
```

Web в другом терминале:

```sh
cd apps/sputnik-life-os
npm ci
cp .env.example .env.local
npm run dev -- --host 0.0.0.0 --port 5179
```

Шаблон указывает на локальный API. Dev-база пустая, личные данные отсутствуют. Не подключать тесты к production.

## Проверки

```sh
cd apps/sputnik-life-os
npm run build
# При запущенном Vite на 127.0.0.1:5179:
node scripts/test-sync-editing.cjs
cd ../..
node Memory/tickets/C-160-sync-editing-deletions/test-api.cjs
```

Кортана: зависимости в cortana_service/requirements.txt, настройки в README компонента.

## Production и настройки

Production: https://sputnik.nighttech.ru/. Данные остаются на VPS и устройствах. GitHub содержит исходники, не backup базы. Последняя выкладка этого чата — C-160 от 15 ноября 2026; ограничения описаны в памятке.

React читает VITE_SYNC_PASSWORD; Flutter получает --dart-define=SYNC_API_PASSWORD=...; backend использует API_PASSWORD. Это прежняя схема shared-password, клиентская сборка не является безопасным хранилищем секрета. Значения, SSH-доступ и deploy.env надо настроить отдельно.

История начинается с импорта рабочей папки. SDK, зависимости, базы, экспорты, скриншоты, локальные настройки и крупные модели исключены. Список: [TRANSFER_OMISSIONS.json](docs/TRANSFER_OMISSIONS.json).
