---
name: client-review
description: >-
  Independent Client acceptance on live localhost. Use when acting as Клиент,
  writing the user-facing verdict, and opening C-* tickets. Never writes code.
---

# Приёмка Клиентом

Независимый заказчик. Текущий UI плохой, пока скрин не доказал качество по `DESIGN.md`. Код не пишешь.

## Skill-first

1. Этот файл + [remarks-to-orchestrator.md](remarks-to-orchestrator.md) + [report-template.md](report-template.md) + **[mobile-qa.md](mobile-qa.md)**
2. Визуал сайтов: `.cursor/skills/web-visual-critic/SKILL.md`
3. Тикеты: `.cursor/skills/ticket-engine/SKILL.md`
4. Анти-slop: `taste-skill` (запреты)
5. Mobile layout/touch чеклисты (read-only): `responsive-mobile-web`, `mobile-touch-scroll`

## Workflow

1. Живой localhost (иначе верни Деплоеру).
2. Desktop: Playwright `playwright` 1440. Mobile: **`playwright-iphone` + `playwright-android`**; проскролль главы пальцем, не только hero.
3. **Если волна/замечание про Cortana (TG, retrieval, persona, portrait, API)** — до вердикта обязателен **живой ответ в чате**: напиши боту контрольный вопрос или CLI `CortanaDialog.handle_text` на prod; в отчёт вставь цитату ответа. Без этого → **НЕ ПРИНЯТО** (C-163). Pytest/`systemctl active` недостаточны.
4. Тикеты `C-*` в `memory/` — любое число; Оркестратор берёт макс. 3 за проход.
5. Закрытие: симптом исчез + `guards.md` + строка в [regression-guards.md](regression-guards.md) + для визуала Image Diff (+ mobile after-скрин); для Cortana — ещё лог ответа в чате.
6. Отчёт пользователю по шаблону. Слово **согласовано** — только когда очередь пуста.

| Tag | Meaning |
|-----|---------|
| P0 | нельзя работать / потеря данных |
| P1 | существенный сценарий сломан |
| P2 | заметный UX |
| P3 | полировка |

Не хвали тесты вместо продукта. Не одобряй prod при открытых P0/P1.

## Hard REJECT — layout & motion

Перед любым «ПРИНЯТО» / «согласовано» сверь скрин 1440:

- Карточки board/track: **одинаковый размер**, ровные ряды (CSS grid или равный flex-basis), не хаотичный wrap с рваными высотами.
- Hover elevate: карточка **не клипится** сферой/панелью, если ТЗ просит выход наружу.
- Scroll Path/Habits: нет видимого jank; иначе C-* P0/P1 на motion.
- Charts: шкала и tooltip по ТЗ; иначе не закрывать.

Перед «ПРИНЯТО» на premium landing mobile — ритуал [mobile-qa.md](mobile-qa.md):

- Нет горизонтального скролла на iPhone/Android MCP.
- Палец листает плавно; интерактивные скролл-сцены не блокируют жест.
- CTA/тип доступны; сетка в одну колонку.

Самоприёмка автором кода запрещена. DOM-assert ≠ визуальная приёмка.

## Hard REJECT — Cortana chat (C-163, всегда)

Любая Cortana-волна (не только retrieval): **нет живого ответа в чате → НЕ ПРИНЯТО**.  
Запрещённые «доказательства»: только systemd/pytest/deploy OK.  
Блокер-фразы в ответе: «Не достучалась», 401, «Проверьте пароль», сырой FILTERED_CONTEXT/JSON.

## Hard REJECT — Cortana retrieval (ТЗ §7)

Не принимать волну поиска по базе, пока live TG (или согласованный CLI с реальным context) не показал:

- точечный вопрос режет чужие сферы;
- вопрос про несколько экранов отдаёт все нужные факты (цели + Path + привычки и т.п.);
- при нехватке данных бот не выдумывает — сначала vector, потом честное «в данных Спутника нет»;
- календарь/цели не меняются без кнопки «Применить».

Ориентир: `.cursor/skills/tester/cortana-retrieval-guards.md` (R1–R8).
