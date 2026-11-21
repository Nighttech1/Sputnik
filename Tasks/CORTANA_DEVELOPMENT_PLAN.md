# План разработки Cortana — Sputnik Life OS

**Версия:** 2026-09-01  
**Источник ТЗ:** `ТЗ на Кортану`  
**Цикл приёмки:** `docs/CLIENT_ORCHESTRATOR_CYCLE.md`

---

## Голосовой диалог и план дня — решение от 21 ноября 2026

Статус: требования зафиксированы. Реализация и проверка доступа к рабочему VPS начнутся после команды Алика.

### Данные и каналы

- Рабочий план хранится на VPS «Спутника». Веб-приложение, Telegram и голосовой интерфейс используют серверный API. Цели, задачи и подзадачи берутся из актуального состояния «Спутника». События берутся из подключённого календаря через существующую интеграцию, если она активна.
- GitHub хранит актуальный код и документацию. Синхронизация личных данных и зеркалирование базы в GitHub исключены.
- Перед подключением внешнего голосового канала проверить доступ к API из среды интеграции. Если API доступен только внутри VPN, проверить защищённое подключение через отдельный шлюз с ограниченными правами. Затем проверить чтение и запись на изолированных данных.

### Бриф и следующий шаг

- Утренний бриф в Telegram собирается непосредственно перед отправкой по московскому времени из текущего календаря и дневного плана. Сначала идут события со временем, затем отдельным списком все задачи на день с подзадачами из плана. Задачи без назначенного времени остаются в списке задач.
- На вопрос «Что мне делать дальше?» Кортана читает актуальный план и называет ближайший запланированный шаг с учётом времени и статуса выполнения. Если последовательность не определена, она прямо говорит об этом и может перечислить имеющиеся пункты. При отсутствии данных сообщает, какой источник недоступен.
- Кортана предлагает изменить план, когда Алик сообщает новые вводные или просит перестроить день. Она показывает предлагаемое изменение и сохраняет его после подтверждения через существующий механизм предложений. После сохранения остальные каналы видят изменение при следующем чтении.

### Запись голосом

- Сценарий: «Кортана, запиши приём у врача на 17:00». Если дата не ясна из разговора, Кортана уточняет её. Затем показывает дату, время и календарь, принимает подтверждение и сообщает об успехе после ответа API. Повтор отправки не создаёт дубликат.
- Запись, сохранённая до формирования брифа на соответствующую дату, появляется в разделе расписания. Если бриф уже отправлен, запись видна в календаре и при повторном запросе брифа или расписания.
- ChatGPT Live умеет работать с доступными подключёнными приложениями. При необходимости подтверждение даётся на экране. На личном Pro собственный MCP-коннектор допускает чтение, а запись через него текущими возможностями тарифа не поддерживается. Проверка чтения из Live на Android остаётся открытой. Голосовую запись проектируем в Кортане через Telegram или интерфейс «Спутника», с тем же серверным API. Если потребуется непрерывный разговор с возможностью записи, целевой интерфейс — голосовой режим внутри «Спутника».
- Документация платформы: [ChatGPT Voice](https://help.openai.com/en/articles/20001274-chatgpt-voice) и [MCP-приложения в ChatGPT](https://help.openai.com/en/articles/12584461-developer-mode-and-full-mcp-apps-in-chatgpt-beta).

### Приёмка

- На тестовых данных добавить событие голосом, подтвердить, проверить его в «Спутнике» и в живом брифе Telegram на выбранную дату. Повторить запрос с изменённым временем и убедиться, что отображается сохранённое изменение.
- Проверить, что бриф перечисляет отдельно события и задачи, а ответ «Что дальше?» ссылается на существующий пункт плана. Сообщить, что планы поменялись, и проверить, что без подтверждения сохраняется прежний план.
- Проверить отдельно отказ от предложения, повторы отправки и недоступность календаря или API. Для приёмки Telegram сохранить пример живого ответа по C-163.

---

## Архитектурное решение: SQLite, не PostgreSQL

| Решение | Обоснование |
|---------|-------------|
| **Остаёмся на SQLite** | Не ломаем Node sync API, `sputnik_data.db`, Drift local, Docker-тома на VPS |
| **`pending_proposals` в SQLite** | Новая таблица в `sputnik_data.db` (additive migration) |
| **ChromaDB** | Оставляем для RAG в `cortana_rag/` (векторы не в SQLite) |
| **Redis** | Не обязателен; proposals хранятся в SQLite |

### Где лежат данные

| Данные | Хранилище |
|--------|-----------|
| Sync (Objectives, Biometrics, …) | `sputnik_data.db` (SQLite, VPS + local Drift) |
| `pending_proposals`, `audit_log`, `coach_notes` | `sputnik_data.db` (новые таблицы) |
| Cortana memory sessions | `memory_storage/` (файлы, как сейчас) |
| RAG vectors | ChromaDB в `cortana_rag/` / `memory/05_Vector_Index` |

### Data safety (обязательно на каждой волне)

- Backup `sputnik_data.db` → `.bak.YYYYMMDD` перед DDL
- Docker: оба тома `-v memory_storage` и `-v sputnik_data.db`
- LLM **не пишет** в БД напрямую — только через HITL executor после approve
- MCP sqlite — read-only

---

## Backlog тикетов (черновик для Клиента)

| ID | Priority | Название | Волна |
|----|----------|----------|-------|
| C-01 | P0 | SQLite: схема `pending_proposals` + `audit_log` + миграция | 1 |
| C-02 | P0 | Backend API: чтение/запись Sputnik data для Cortana tools | 1 |
| C-03 | P0 | LangGraph agent + HITL (`propose` / `apply`) | 2 |
| C-04 | P0 | Tools: habits, objectives, coach_notes (SQLite) | 2 |
| C-05 | P1 | `GoogleCalendarService` OAuth2 + CRUD | 3 |
| C-06 | P0 | Tools `gcal_*` + интеграция в proposals | 3 |
| C-07 | P0 | Telegram bot Aiogram 3.x + inline кнопки | 4 |
| C-08 | P1 | Whisper STT для голосовых | 4 |
| C-09 | P1 | Брифы и отчёты в Telegram | 4 |
| C-10 | P2 | Premium UI по референсу (web, GSAP/Lenis) | 5 |

Оркестратор: **≤3 тикета за волну**, без overlapping paths.

---

## Волна 1 — SQLite: данные Cortana

**Тикеты:** C-01, C-02  
**Детали:** [`waves/WAVE-01-sqlite-cortana-data.md`](waves/WAVE-01-sqlite-cortana-data.md)

**Chain:** Архитектор → Backend → Тестировщик → Фиксер → Деплоер (localhost) → **Клиент**

**Цель:**
- Таблицы в `sputnik_data.db`:
  - `pending_proposals` (id, user_id, payload JSON, status, created_at, resolved_at)
  - `audit_log` (action_id, tool_name, payload, created_at)
  - `coach_notes` (topic, insight_text, created_at) — для `log_coach_note`
- Additive migration в Node backend (`safe-db-migrations`)
- API endpoints для Cortana: read sync data, create/resolve proposal, audit
- Существующий Flutter sync **не ломается**

**Запрещено:** Telegram, GCal, LangGraph UI, смена БД на Postgres

**Приёмка Клиента (обязательна):**
```
🧑‍💼 КЛИЕНТ — ПРИЁМКА ВОЛНЫ 1
Вердикт: ПРИНЯТО / ПРИНЯТО С ЗАМЕЧАНИЯМИ / НЕ ПРИНЯТО
Проверено: миграция additive, backup есть, sync Flutter↔API работает, proposals CRUD, guards.md
P0/P1: ...
```

---

## Волна 2 — Cortana core: LangGraph + HITL

**Тикеты:** C-03, C-04  
**Детали:** [`waves/WAVE-02-cortana-core.md`](waves/WAVE-02-cortana-core.md)

**Chain:** Архитектор → AI Bridge → Backend → Тестировщик → Фиксер → Деплоер → **Клиент**

**Цель:**
- Сервис `cortana_service/` (расширение `cortana_rag/`, не дублировать)
- LangGraph graph: persona из ТЗ, tool calling
- `propose_plan_changes` → INSERT `pending_proposals` status=pending
- `apply_pending_proposal` → transaction SQLite + audit_log
- Tools: `toggle_habit`, `update_objective_progress`, `log_coach_note`
- Pydantic schemas, unit-тесты tools
- Скиллы: `cortana-stack`, `langgraph-human-in-the-loop`

**Запрещено:** Telegram handlers, GCal OAuth (только интерфейсы/stubs)

**Приёмка Клиента:**
```
🧑‍💼 КЛИЕНТ — ПРИЁМКА ВОЛНЫ 2
Вердикт: ...
Проверено: propose без approve не мутирует данные; apply пишет audit; тесты зелёные
Сценарий: CLI/API симуляция propose → apply/reject
```

---

## Волна 3 — Google Calendar API

**Тикеты:** C-05, C-06  
**Детали:** [`waves/WAVE-03-google-calendar.md`](waves/WAVE-03-google-calendar.md)

**Chain:** Архитектор → AI Bridge → Backend → Тестировщик → Фиксер → Деплоер → **Клиент**

**Цель:**
- `GoogleCalendarService`: OAuth2, refresh token
- Tools: `gcal_list_events`, `gcal_create_event`, `gcal_patch_event`, `gcal_delete_event`
- В `propose_plan_changes`: `gcal_operations` в payload
- `apply_pending_proposal`: GCal только после approve
- Заменить/дополнить read-only iCal (`calendar_feed_service.dart`) — по spec Архитектора

**Приёмка Клиента:**
```
🧑‍💼 КЛИЕНТ — ПРИЁМКА ВОЛНЫ 3
Вердикт: ...
Проверено: list/create/patch/delete в тестовом календаре; без approve — нет изменений в GCal
```

---

## Волна 4 — Telegram bot + голос + брифы

**Тикеты:** C-07, C-08, C-09 (если >3 — разбить на 4a/4b)  
**Детали:** [`waves/WAVE-04-telegram-bot.md`](waves/WAVE-04-telegram-bot.md)

**Chain:** Архитектор → AI Bridge → Backend → Тестировщик → Фиксер → Деплоер → **Клиент**

**Цель:**
- Aiogram 3.x: текст + голос (Whisper STT)
- Inline: `approve:{id}`, `reject:{id}`, корректировка текстом
- Diff-карточка перед apply
- Коучинг-персона из ТЗ
- `/brief` — сводка из SQLite + GCal
- Уведомления о статусе операций

**Env (нужны до старта волны):** `TELEGRAM_BOT_TOKEN`, LLM API key, `OPENAI_API_KEY` (Whisper)

**Приёмка Клиента:**
```
🧑‍💼 КЛИЕНТ — ПРИЁМКА ВОЛНЫ 4
Вердикт: ...
Проверено в реальном Telegram: голос→текст, propose→кнопки→apply, бриф, нет silent mutations
```

---

## Волна 5 — Premium UI (опционально, после Cortana)

**Тикет:** C-10  
**Детали:** [`waves/WAVE-05-premium-ui.md`](waves/WAVE-05-premium-ui.md)

**Референс:** `images/TG bot/Gemini_Generated_Image_cs0wrmcs0wrmcs0w.jfif`

**Chain:** Архитектор → Frontend (профиль A) → Motion → Тестировщик → Фиксер → Деплоер → **Клиент**

**Стек:** Next.js/React + GSAP/Lenis — **не Flutter** для luxury motion.

**Приёмка Клиента:**
```
🧑‍💼 КЛИЕНТ — ПРИЁМКА ВОЛНЫ 5
Вердикт: согласовано — только если волны 1–4 приняты и P0 закрыты
Проверено: localhost 1440/390, image-compare vs референс, motion, anti-slop
```

---

## Финал цикла

Цикл завершён только когда:
1. Все `C-*` закрыты с `guards.md`
2. Клиент написал **«согласовано»** по каждой волне

```
🧑‍💼 КЛИЕНТ — ИТОГ ЦИКЛА
**Вердикт:** согласовано

📋 ОРКЕСТРАТОР — КАК ОТРАБОТАЛИ ТИКЕТЫ
[волны, guards, localhost, риски]
```

**После «согласовано»:** `flutter build windows` (exe) и VPS — только с явного «да на прод».

---

## Промпт для старта в новом чате

Скопируй целиком:

```text
Прочитай tasks/CORTANA_DEVELOPMENT_PLAN.md и docs/CLIENT_ORCHESTRATOR_CYCLE.md.
Запусти цикл Клиент↔Оркестратор.

РЕШЕНИЕ: остаёмся на SQLite (sputnik_data.db). PostgreSQL не внедряем.

Обязательно прочитай:
- .cursor/rules/orchestrator.mdc
- .cursor/rules/team-org.mdc
- .cursor/registry/agents.md
- .cursor/rules/client.mdc
- ТЗ на Кортану
- knowledge/area_sputnik/_index.md
- tasks/waves/WAVE-01-sqlite-cortana-data.md

ЖЁСТКИЕ ПРАВИЛА:
1. На КАЖДОЙ волне в конце — приёмка Клиентом. Без вердикта — следующая волна запрещена.
2. Оркестратор — макс. 3 тикета C-* за волну.
3. Тикет закрыт только с guard в memory/tickets/.../guards.md.
4. Data-safety: backup sputnik_data.db перед DDL; не удалять memory_storage/; Docker — оба тома.
5. LLM не пишет в БД без HITL approve.

Сначала КЛИЕНТ:
- Создай тикеты C-01…C-10 в memory/tickets/ по плану в tasks/
- Начни волну 1 (SQLite proposals + API)

В конце каждого шага — отчёт всех агентов (🏗️ 🔌 🤖 🎨 🧪 🔧 🚀 🧑‍💼).
```

---

## Промпт продолжения (волна N)

```text
Оркестратор, продолжай по tasks/CORTANA_DEVELOPMENT_PLAN.md.
Волна N: [номер и название из tasks/waves/].
Предыдущая волна принята Клиентом: [да/нет, вердикт].
SQLite only — Postgres не трогать.
Строгая приёмка Клиентом в конце волны обязательна.
```
