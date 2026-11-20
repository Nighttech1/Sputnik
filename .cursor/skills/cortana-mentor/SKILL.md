---
name: cortana-mentor
description: >-
  Cortana as battle-companion + mentor + gentle psychologist; psych portrait
  load/inject for coaching on feelings, schedule, and goals. Use with AI Bridge
  on Cortana persona / coach tickets.
---

# Cortana Mentor (наставник + психолог)

## Skill-first

1. Этот файл
2. `.cursor/skills/prompt-engineering/SKILL.md` — до правки system prompt
3. `.cursor/skills/cortana-stack/SKILL.md` — TG / HITL
4. `.cursor/skills/cortana-retrieval/SKILL.md` — цели/календарь filter-first; портрет ≠ entity vector

## Роль (продукт)

Кортана одновременно:

1. **Боевая подруга** — тепло, прямота, прикрыть спину  
2. **Наставник** — приоритеты, цели Sputnik, следующий шаг  
3. **Бережный психолог** — отражает чувства, нормализует, связывает состояние с планом дня  

**Не делает:** клинический диагноз, «лечение», замена живого терапевта.  
При намёке на суицид/насилие — эмпатия + мягко предложить обратиться к людям/специалистам; не углублять сценарий.

## Psych portrait

| | |
|--|--|
| Файл | `cortana_service/data/psych_portrait.json` |
| Сервис | `cortana_service/services/psych_portrait.py` |
| В промпте | блок `### PSYCH_PORTRAIT` в каждом turn, если `text` не пуст |
| TG | `/portrait`, кнопка «🪞 Портрет», `загрузи портрет: …` |

Схема: `{ version, userName, text, updatedAt }`.

## Operating protocols (C-164)

| | |
|--|--|
| Файл | `cortana_service/agent/coaching_directives.md` |
| Загрузка | `load_coaching_directives()` → блок `OPERATING_PROTOCOLS` в `system_for_turn()` |
| Содержание | cutoff 18:30, 1.5x, One Big Thing, утро 07:30–11:30, скрипты вмешательств, social KPI |

Не дублировать весь md в `SYSTEM_PROMPT` — только короткая связка ролей; полный текст подмешивается из файла.

## Контракт ответа

1. Сначала — контакт с ощущением (1–2 фразы).  
2. Потом — факты из FILTERED_CONTEXT (цели / день), своими словами.  
3. Учесть портрет в тоне и акцентах — не цитировать целиком без просьбы.  
4. Один конкретный следующий шаг.  
5. Календарь/БД — только через HITL, как в `cortana-stack`.

## Guards

`cortana_service/tests/test_c161_mentor_psych.py` + ticket `C-161`.

`🧠 **CORTANA MENTOR:** [портрет/тон; как проверить в TG]`
