---
product: Cortana Premium UI
version: 1.0.0
mode: image-reference
reference: images/TG bot/Gemini_Generated_Image_cs0wrmcs0wrmcs0w.jfif
---

# DESIGN.md — Cortana Premium UI

## Intent

Premium sci-fi cockpit landing for Cortana — personal AI coach with HITL. Feels like a spacecraft command deck, not a SaaS dashboard.

## Color tokens

| Token | Value | Role |
|-------|-------|------|
| `--color-bg-deep` | `#0c1220` | Page background |
| `--color-bg-panel` | `#141c2b` | Panels, cards |
| `--color-bg-elevated` | `#1a2332` | Elevated surfaces |
| `--color-gold` | `#c9a962` | Accent ring, labels |
| `--color-gold-dim` | `#8a7340` | Secondary gold |
| `--color-teal` | `#3dd6c3` | Status glow, links |
| `--color-text` | `#e8edf5` | Primary text |
| `--color-text-muted` | `#8b9bb4` | Secondary text |
| `--color-danger` | `#e85d5d` | Reject / alert |

## Typography

| Role | Family | Weight | Notes |
|------|--------|--------|-------|
| Display | Syne | 600–700 | Headlines, nav |
| Body | DM Sans | 400–500 | Copy, UI |

## Spacing (8pt grid)

`--space-1: 8px` … `--space-8: 64px`

## Motion

- Scroll: Lenis, duration ~1.1, `prefers-reduced-motion: reduce` → native scroll
- Reveal: GSAP ScrollTrigger, opacity + translateY(24px), stagger 0.08s, ease `power2.out`
- Micro: gold ring pulse on avatar (subtle, 4s loop) — disabled with reduced motion
- No ease-in entrances

## Components

- **Avatar frame** — circular, 2px gold gradient border, cockpit photo
- **Status pill** — teal dot + label
- **Command panel** — left border gold, monospace hints
- **CTA primary** — gold outline → fill on hover

## Anti-slop

- No indigo/purple gradients
- No pure `#000`
- No Inter/Roboto
- No generic card shadows
