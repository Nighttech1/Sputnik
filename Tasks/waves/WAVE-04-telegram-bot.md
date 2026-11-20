# Волна 4 — Telegram bot + голос + брифы

**Тикеты:** C-07, C-08, C-09  
**Зависит от:** волна 3 принята  
**Статус:** код готов; live TG + GCal OAuth — по handoff и приёмке Клиента

> Если тикетов >3 — разбить на волну 4a (C-07, C-08) и 4b (C-09).

## Chain

```
Архитектор → AI Bridge → Backend → Тестировщик → Фиксер → Деплоер → Клиент
```

## Env (нужны до старта)

```
TELEGRAM_BOT_TOKEN=
OPENAI_API_KEY=          # Whisper STT
# + LLM keys из cortana_rag
```

## Цели

### C-07 — Aiogram 3.x bot

```
cortana_service/
  bot/
    main.py
    handlers/
      messages.py
      callbacks.py
      voice.py
    keyboards.py
```

- Текстовые сообщения → LangGraph agent
- InlineKeyboard:
  - `callback_data="approve:{proposal_id}"`
  - `callback_data="reject:{proposal_id}"`
- Форматированный diff перед кнопками
- Текстовые правки: «на 18:00» → update proposal → новые кнопки

### C-08 — Whisper STT

- Voice message → download → Whisper API → text → agent
- Ошибки STT — понятное сообщение пользователю

### C-09 — Брифы и отчёты

- `/brief` — сводка: objectives progress, habits today, GCal на день
- После apply/reject — подтверждение в TG
- Опционально: scheduled brief (cron / asyncio task)

## Guards

- [ ] Реальный TG: текст → ответ
- [ ] Голос → текст → ответ
- [ ] Propose → кнопки → apply/reject
- [ ] Секреты не в логах
- [ ] SQLite sync не сломан после операций Cortana

## Запрещено

- Silent mutations
- Прямой write LLM в SQLite

## Приёмка Клиента

Проверка **в реальном Telegram** (не моки):
1. Голосовое «я устал, не сделал привычки»
2. Коучинг + proposal с diff
3. Approve → данные в app/sync обновились
4. `/brief` читаемый
