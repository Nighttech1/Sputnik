# Волна 5 — Premium UI по референсу

**Тикет:** C-10  
**Приоритет:** P2  
**Зависит от:** волны 1–4 приняты; Cortana функционал не должен пострадать

## Референс

`images/TG bot/Gemini_Generated_Image_cs0wrmcs0wrmcs0w.jfif`

## Chain

```
Архитектор → Frontend (профиль A) → Motion → Тестировщик → Фиксер → Деплоер → Клиент
```

## Скиллы

- `image-to-luxury-ui`
- `create-design-md` → DESIGN.md
- `luxury-web-craft`
- `web-motion-engine`, `emil-animate`
- `plugins/frontend/anti_slop_scan.py`

## Стек

**Next.js/React или HTML/CSS/JS + GSAP + Lenis**

Не Flutter — для luxury scroll/motion.

Отдельный пакет, например `apps/cortana-ui/` или `apps/sputnik-premium/`.

## Workflow

1. Разбор референса (композиция, тип, материалы)
2. `DESIGN.md` в корне UI-пакета
3. Вёрстка + Motion
4. image-compare MCP vs референс
5. 1440px и 390px

## Связь с Cortana

UI может быть:
- оболочка для TG bot landing / status dashboard
- или premium-экран в web-версии Sputnik

Не трогать `sputnik_flutter/` sync и SQLite без spec.

## Guards

- [ ] anti_slop_scan чистый
- [ ] image-compare с референсом (допустимое отклонение — в spec)
- [ ] reduced-motion
- [ ] Cortana TG bot после волны 4 всё ещё работает

## Приёмка Клиента

```
🧑‍💼 КЛИЕНТ — ПРИЁМКА ВОЛНЫ 5
Вердикт: согласовано — только если 1–4 приняты
```

Финальное **«согласовано»** по всему циклу — только здесь, если P0/P1 закрыты.
