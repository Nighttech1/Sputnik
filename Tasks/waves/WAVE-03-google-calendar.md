# Волна 3 — Google Calendar API

**Тикеты:** C-05, C-06  
**Зависит от:** волна 2 принята  
**Статус:** принята Клиентом (2026-09-01)

## Chain

```
Архитектор → AI Bridge → Backend → Тестировщик → Фиксер → Деплоер → Клиент
```

## Цели

### C-05 — GoogleCalendarService

```
cortana_service/
  services/
    google_calendar.py
```

- OAuth2 (authorization code + refresh token)
- Хранение токенов: env / secure file (не в git)
- Методы: list, create, patch, delete

**Env:**
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REFRESH_TOKEN` (или flow для первичной авторизации)

### C-06 — gcal tools в proposals

Tools:
- `gcal_list_events(time_min, time_max)`
- `gcal_create_event(...)`
- `gcal_patch_event(...)`
- `gcal_delete_event(event_id)`

В `propose_plan_changes`:
```json
{
  "reason": "...",
  "gcal_operations": [{"op": "patch", "event_id": "...", "start_iso": "..."}],
  "sputnik_operations": [...]
}
```

`apply_pending_proposal` выполняет gcal_operations **только после approve**.

## Связь с Flutter

Сейчас: `calendar_feed_service.dart` — read-only iCal.

Архитектор решает:
- A) GCal API только для Cortana/TG, Flutter остаётся на iCal
- B) Постепенно перевести Flutter на тот же API

Не ломать существующий iCal без spec.

## Guards

- [ ] list events возвращает данные
- [ ] create → patch → delete в тестовом календаре
- [ ] Без approve — 0 изменений в GCal
- [ ] OAuth refresh работает

## Приёмка Клиента

Ручной сценарий:
1. «Перенеси встречу на 18:00» → diff в proposal
2. Approve → событие в GCal изменено
3. Reject → GCal без изменений
