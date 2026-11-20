# Инструкция для агента: доступ Cortana к редактированию Google Calendar

**Кому:** отдельный чат-агент (настройка OAuth, без кода Cortana).  
**Цель:** включить **реальную запись** в Google Calendar через backend Sputnik (не iCal из Flutter).  
**Правило data-safety:** не удалять `sputnik_data.db`, `memory_storage/`, бэкапы.

> **Чекпоинт пользователя (2026-09-01):** Части 1–2 ✅, **сейчас Часть 3** (refresh token). Продолжить завтра → `tasks/handoffs/GCAL-OAUTH-PROGRESS.md`

---

## Контекст (прочитай перед шагами)

| Контур | Чтение | Запись |
|--------|--------|--------|
| Flutter Temporal (iCal/embed) | ✅ | ❌ read-only |
| Cortana backend (OAuth2) | ✅ | ✅ только после HITL approve |

Сейчас на dev часто `GCAL_MOCK=true` → календарь **не меняется по-настоящему**.  
Нужно: OAuth refresh token в `Sputnik шаблон html/backend/.env` и `GCAL_MOCK=false`.

Файлы проекта:
- Backend: `Sputnik шаблон html/backend/`
- Скрипт OAuth: `Sputnik шаблон html/backend/scripts/gcal-oauth-setup.js`
- Проверка статуса: `GET http://127.0.0.1:3099/api/cortana/gcal/status` (порт из `.env`)

---

## Шаг 1 — Google Cloud Console

1. Открой [Google Cloud Console](https://console.cloud.google.com/).
2. Выбери проект (или создай, например `Sputnik-Cortana`).
3. **APIs & Services → Library** → включи **Google Calendar API**.
4. **APIs & Services → OAuth consent screen**:
   - User type: **External** (или Internal если Workspace).
   - Добавь scope: `https://www.googleapis.com/auth/calendar`.
   - Добавь свой Google-аккаунт в **Test users** (пока app в Testing).
5. **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Desktop app**.
   - Сохрани **Client ID** и **Client Secret**.

**Выход шага:** `GOOGLE_CLIENT_ID` и `GOOGLE_CLIENT_SECRET` (не коммитить в git).

---

## Шаг 2 — Refresh token на машине пользователя

В PowerShell (Windows), из корня репозитория:

```powershell
cd "d:\Applications\Sputnik\Sputnik шаблон html\backend"

$env:GOOGLE_CLIENT_ID = "<CLIENT_ID>"
$env:GOOGLE_CLIENT_SECRET = "<CLIENT_SECRET>"

node scripts/gcal-oauth-setup.js
```

1. Откроется URL в браузере → войти под **тем же аккаунтом**, чей календарь в Sputnik.
2. Разрешить доступ к календарю.
3. В терминале появится строка `GOOGLE_REFRESH_TOKEN=...` — скопировать.

**Выход шага:** `GOOGLE_REFRESH_TOKEN`.

---

## Шаг 3 — Backend `.env` и перезапуск

Отредактируй `Sputnik шаблон html/backend/.env` (создай из `env.example`, если нет):

```env
GOOGLE_CLIENT_ID=<из шага 1>
GOOGLE_CLIENT_SECRET=<из шага 1>
GOOGLE_REFRESH_TOKEN=<из шага 2>
GOOGLE_CALENDAR_ID=alexkarahanyan1@gmail.com
GCAL_MOCK=false
STORAGE_MODE=sqlite
PORT=3099
```

Перезапусти backend:

```powershell
cd "d:\Applications\Sputnik\Sputnik шаблон html\backend"
$env:STORAGE_MODE="sqlite"
$env:GCAL_MOCK="false"
node server.js
```

Проверка:

```powershell
Invoke-RestMethod http://127.0.0.1:3099/api/cortana/gcal/status
```

Ожидается:
- `mock: false`
- `configured: true`
- `canWrite: true`

Список событий (read):

```powershell
Invoke-RestMethod "http://127.0.0.1:3099/api/cortana/gcal/events?time_min=2026-09-01T00:00:00Z"
```

**Выход шага:** backend с реальным GCal, без mock.

---

## Шаг 4 — Приёмка **Клиентом** (обязательно до «согласовано»)

> **@Cortana Клиент:** ничего не согласовывай, пока сам не потыкаешь кнопки и не прогонишь пользовательские сценарии в **реальном** Telegram и/или CLI. Зелёные unit-тесты ≠ приёмка.

### Сценарии (минимум)

| # | Действие | Ожидание |
|---|----------|----------|
| 1 | Статус API `canWrite: true` | mock выключен |
| 2 | CLI: propose patch → **approve** | в ответе `approval: approved`, gcal result не пустой |
| 3 | CLI: propose patch → **reject** | календарь без изменений |
| 4 | Telegram: текст «не успел тренировку» | коучинг + proposal с кнопками |
| 5 | Telegram: **✅ Применить** | подтверждение, habit/sync обновился |
| 6 | Telegram: голосовое → текст | ответ не пустой, без падения |
| 7 | `/brief` | читаемая сводка (habits, objectives, события дня) |
| 8 | Без нажатия approve | **ни одного** silent change в GCal/SQLite |

### Вердикт Клиента (шаблон)

```
🧑‍💼 КЛИЕНТ — ПРИЁМКА GCal OAuth + TG (волна 3–4)
Вердикт: ПРИНЯТО / ПРИНЯТО С ЗАМЕЧАНИЯМИ / НЕ ПРИНЯТО
Проверено: [скрины TG, approve/reject, /brief, status canWrite]
P0/P1: ...
```

Без **ПРИНЯТО** по шагу 4 — не писать пользователю «календарь подключён для редактирования».

---

## Частые проблемы

| Симптом | Решение |
|---------|---------|
| `canWrite: false`, `mock: true` | `GCAL_MOCK=false`, перезапуск backend |
| Нет refresh token | Отозвать app в [Google Account permissions](https://myaccount.google.com/permissions), повторить setup с `prompt=consent` |
| 403 Calendar API | Calendar API не включён в проекте |
| 404 на `/api/cortana/gcal/status` | Старый backend — перезапустить с актуальным кодом |
| Flutter видит календарь, Cortana нет | Разные контуры: Flutter=iCal, Cortana=OAuth |

---

## Что не делать

- Не коммитить `.env`, refresh token, bot token.
- Не удалять `sputnik_data.db` / `memory_storage/`.
- Не включать Postgres для этой задачи (SQLite only).
