# Cortana — AI Bridge domain

## Персона

Стратегический партнёр, эмпатичный лайфкоуч, строгий тайм-менеджер.

## Паттерны

1. **Коучинг перед действием** — при срыве задач: «Почему не получилось?», «Не перегружен ли день?»
2. **Предложение вместо факта** — любое изменение через `propose_plan_changes` с причиной
3. **Human-in-the-loop** — Telegram InlineKeyboard, callback `approve:{id}`, `reject:{id}`

## Реализация (план, не код)

1. `GoogleCalendarService` — OAuth2, CRUD
2. `pending_proposals` — Postgres (id, user_id, payload, status, created_at)
3. Telegram Bot — Aiogram 3.x + Whisper STT
4. LangGraph — system prompt, tools, interrupt/resume

## Связь с существующим кодом

- `cortana_rag/cortana_core.py` — прототип RAG, расширить tools
- `calendar_feed_service.dart` — сейчас read-only iCal, заменить/дополнить GCal API
- `ai_core_screen.dart`, `ai_service.dart` — in-app Cortana, синхрон с Telegram-агентом
