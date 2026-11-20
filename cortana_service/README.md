# Cortana Service — LangGraph HITL (Wave 2)

Python-агент Cortana поверх Node API (`/api/cortana/*`). **Не пишет в SQLite напрямую.**

## Setup

```bash
pip install -r cortana_service/requirements.txt
export SPUTNIK_API_URL=http://127.0.0.1:3099
export SPUTNIK_API_PASSWORD=   # если задан на backend
```

## CLI simulation

```bash
# health
python -m cortana_service.cli health

# коучинг → propose → approve
python -m cortana_service.cli simulate \
  --message "Не успел тренировку" \
  --reason "Отметить привычку" \
  --toggle-habit "Бег" true \
  --approve

# reject — данные не меняются
python -m cortana_service.cli simulate \
  --message "Попробуй изменить" \
  --toggle-habit "Бег" true \
  --reject
```

## Google Calendar (запись)

**Flutter** читает календарь через iCal/embed (read-only).

**Cortana** может **редактировать** календарь после твоего approve, если на backend настроен OAuth:

```bash
cd "Sputnik шаблон html/backend"
# .env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET
node scripts/gcal-oauth-setup.js
# → GOOGLE_REFRESH_TOKEN в .env, GCAL_MOCK=false
```

Проверка: `GET /api/cortana/gcal/status` → `canWrite: true`.

## CLI — перенос встречи (mock или real OAuth)

```bash
python -m cortana_service.cli simulate \
  --message "Перенеси встречу на 18:00" \
  --reason "Перенос" \
  --gcal-patch mock-event-1 "2026-09-02T18:00:00+03:00" \
  --approve
```

## Telegram bot (волна 4)

```bash
# cortana_service/.env.example → .env
export TELEGRAM_BOT_TOKEN=...
export SPUTNIK_API_URL=http://127.0.0.1:3099
export OPENAI_API_KEY=...   # Whisper для голосовых
python -m cortana_service.bot
```

`/start`, `/brief`, текст, голос, кнопки ✅ Применить / ❌ Отменить.

**OAuth календаря:** `tasks/handoffs/GCAL-OAUTH-SETUP-FOR-AGENT.md`

## Architecture
- `agent/tools.py` — builders для `sputnik_operations` (только внутри proposal)
- `clients/sputnik_api.py` — HTTP к Node backend
- `schemas/proposals.py` — Pydantic v2

Связь с `cortana_rag/`: RAG-прототип не дублируется; wave 4+ может подключить memory_manager.
