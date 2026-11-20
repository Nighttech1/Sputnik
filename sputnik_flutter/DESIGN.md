# DESIGN.md — Objectives Kanban + Path Milestone Vision (WAVE-05)

Source refs:
- `Tasks/references/objectives_kanban_goal_tracking.png`
- `Tasks/references/milestone_detailed_notes_vision.png`

## Tokens

| Token | Value |
|-------|-------|
| bg | `#0A1622` |
| panel | `#0D1B2A` @ ~80% |
| cyan | `#00E5FF` / `#4EE2EC` |
| success | `#00FF88` |
| text | `#E6F7FF` |
| muted | `#7A9BB0` |

## Motion

- Open: opacity + scale 0.96→1, 160–180ms, `easeOutCubic`
- Column stagger 40ms
- No `Curves.easeIn`, no layout-size animations

## Surfaces

- Objectives sphere open → `ObjectivesKanbanModal` (3-month kanban + tactical log + stats)
- Path age tap → `PathMilestoneVisionModal` (quote, sphere rail, COMMIT/ACTIVE/CLOSE)
