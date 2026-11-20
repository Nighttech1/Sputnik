# GCal OAuth — прогресс настройки (чекпоинт)

**Обновлено:** 2026-09-01  
**Статус:** на паузе, продолжить завтра  
**Текущий шаг:** **Часть 3** — одноразовая авторизация на ПК (`gcal-oauth-setup.js`)

---

## Пройдено

| Часть | Что сделано | Статус |
|-------|-------------|--------|
| 1 | Google Cloud Console: проект, Calendar API, OAuth consent, Desktop client | ✅ |
| 2 | Client ID / Secret сохранены (`Cortana/Google calendar keys`) | ✅ |

## Сейчас (Часть 3)

Запустить на ПК:

```powershell
cd "d:\Applications\Sputnik\Sputnik шаблон html\backend"

$env:GOOGLE_CLIENT_ID = "<из Cortana/Google calendar keys>"
$env:GOOGLE_CLIENT_SECRET = "<из Cortana/Google calendar keys>"

node scripts/gcal-oauth-setup.js
```

Дальше:
1. Открыть URL из терминала в браузере.
2. Войти под **alexkarahanyan1@gmail.com** (тот же аккаунт, что календарь).
3. Разрешить доступ к Google Calendar.
4. Скопировать `GOOGLE_REFRESH_TOKEN=...` из терминала.

## Осталось после Части 3

| Часть | Действие |
|-------|----------|
| 4 | Прописать токены в `Sputnik шаблон html/backend/.env`, `GCAL_MOCK=false`, перезапуск backend |
| 5 | Проверка: `Invoke-RestMethod http://127.0.0.1:3099/api/cortana/gcal/status` → `canWrite: true` |
| 6 | Приёмка в Telegram: proposal → **✅ Применить**, `/brief`, без silent changes |

---

**Полная инструкция:** `tasks/handoffs/GCAL-OAUTH-SETUP-FOR-AGENT.md`

**Для агента в новом чате:** «Продолжаем GCal OAuth с Части 3, чекпоинт в `tasks/handoffs/GCAL-OAUTH-PROGRESS.md`».
