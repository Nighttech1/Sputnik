---
product: Sputnik Life OS
version: 1.0.0
mode: image-reference
reference: Tasks/references/objectives_kanban_goal_tracking.png
motion_ref: https://21st.dev/
---

# DESIGN.md — Sputnik Life OS (React)

## Intent

Sci-fi HUD cockpit for life goals. Dark navy glass + neon cyan/emerald. Not SaaS cards. Feels like a spacecraft objectives bay.

## Color tokens

| Token | Value | Role |
|-------|-------|------|
| `--bg` | `#010B14` / `#0A1622` | Deep background |
| `--panel` | `#0D1B2Acc` | Glass panels |
| `--cyan` | `#00E5FF` | Primary HUD |
| `--green` | `#00FF88` | Success / complete |
| `--text` | `#E6F7FF` | Primary text |
| `--muted` | `#7A9BB0` | Secondary |

## Typography

| Role | Family | Notes |
|------|--------|-------|
| Display / HUD labels | Syne | All-caps letter-spacing |
| Body | DM Sans | UI copy |
| Mono / sync | JetBrains Mono | LAST_SYNC, logs |

## Motion (21st.dev language)

- Lenis smooth scroll, duration ~1.1
- GSAP entrances: opacity + y/scale, `power2.out`, 160–200ms
- Column stagger 60–80ms
- No ease-in. Honor `prefers-reduced-motion`

## Surfaces

- Thin cyan borders + soft outer glow (`box-shadow`)
- Progress bars: thick cyan glow
- Completed cards: green border + check

## Layout — Objectives sphere window

1. Top-right HUD switchers: year · yearly goal · month (chevron style)
2. Columns = **monthly goals** of selected month (not calendar months)
3. Expand → weeks → days
4. Side «+ monthly goal»
5. Right rail: Tactical Log + donut + velocity + bars
6. Board scrolls away; Evolution Tree can fill viewport

## Anti-slop

- No indigo/purple mesh
- No Inter/Roboto as sole voice
- No generic card stack shadows
- No ease-in entrances
