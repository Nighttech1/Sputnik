# Tasks — план разработки Cortana / Sputnik

Стартовый документ для нового чата:

**→ [`CORTANA_DEVELOPMENT_PLAN.md`](CORTANA_DEVELOPMENT_PLAN.md)**

Скопируй блок **«Промпт для старта в новом чате»** из этого файла.

## Решение по БД

**Остаёмся на SQLite.** PostgreSQL не внедряем — чтобы не ломать существующий sync (`sputnik_data.db`), Drift local и `memory_storage/`.

`pending_proposals` и audit — новые таблицы в том же SQLite (additive migration).

## Волны

| Волна | Фокус | Файл |
|-------|--------|------|
| 1 | SQLite: proposals + data layer | `waves/WAVE-01-sqlite-cortana-data.md` |
| 2 | Cortana core: LangGraph + HITL + tools | `waves/WAVE-02-cortana-core.md` |
| 3 | Google Calendar API | `waves/WAVE-03-google-calendar.md` |
| 4 | Telegram bot + Whisper + брифы | `waves/WAVE-04-telegram-bot.md` |
| 5 | Premium UI (референс-картинка) | `waves/WAVE-05-premium-ui.md` |

На каждой волне — **обязательная приёмка Клиентом** перед следующей.
