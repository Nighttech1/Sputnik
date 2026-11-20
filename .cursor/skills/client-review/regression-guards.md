## C-109 Path scroll flash
- shell__main::before position fixed + height 100dvh
- path / path-sphere / path__stack / blog-card--path solid dark underpaint
- media img background #0a1622
- warmMany(STOCK) on Path mount

## C-109 Habits 2-row / gutters / trash (W-2026-09-13-1)
- `.bio` desktop `--bio-gutter: 240px`; mobile ≤767 keeps 14px + safe-area
- `.bio__track`: `grid-template-rows: 1fr 1fr` + `grid-auto-flow: column`
- `habit-card__del` in `.habit-card__right`, not in `.habit-card__name-row`

## C-110 Logo (superseded by C-111)
- Prefer SputnikMarkIcon SVG in shell; jpg mark deprecated for chrome

## C-110 Sphere scroll / week CRUD / scrollbar (W-2026-09-13-1)
- `GoalColumn` `onDelete` X + `copyWeek` + `removeWeek` confirm
- `.goal-col__body` `data-lenis-prevent` + overflow-y auto + wheel stopPropagation
- `.sphere-card__scroll` scrollbar hidden (`scrollbar-width: none` + webkit none)

## C-111 HUD satellite logo
- AppShell `.shell__logo` = SputnikMarkIcon SVG (cyan stroke)

## C-111 Cortana daily/weekly retrieval (W-2026-09-13-1) — pending Fixer
- Filter/vector must emit/index day lines; week title = `text` **or** `label` (Life OS)
- pytest retrieval/digest/brief green; live TG blocked by C-95/C-96

## C-112 Sphere native icon
- SphereBoard identity = SphereHudIcon(sphere.id), not app mark

## C-148 Sync LWW / syncRevision stale guard (W-sync-lww)
- GET `/api/sync` always includes finite `syncRevision` (+ `syncUpdatedAt`)
- PUT matching `baseRevision` → **200** and revision bump; data counts unchanged on identical spheres rewrite
- PUT stale `baseRevision` → **409** `SYNC_STALE`; dump counts unchanged
- PUT missing base when server rev ≥ 1 → **409** `SYNC_REVISION_REQUIRED`
- Empty `calendar_events` anti-wipe still **409** (with correct base)
- Guard: `memory/tickets/C-148-sync-lww-stale-guard/guards.md` (+ `guards-run.mjs`)

## C-155 Data wipe / richer-local / no auto-pull (W-2026-09-20-DATA-WIPE-GUARD)

- Refuse thinner remote overwrite (Flutter + React)
- Server PUT shrink → **409** `SYNC_SHRINK_REJECTED`; empty/stale guards intact
- Guard: `memory/tickets/C-155-data-wipe-regression-guards/guards.md` (+ `guards-run.mjs`)
- **Superseded in part by C-158:** Flutter `pullOnStart` re-enabled **with** anti-thin / localRicher refuse (not blind overwrite)

## C-157…C-159 VPS SoT restore + hydrate + backup freq (W-2026-09-20-VPS-SOT-BACKUP)

- Prod GET `/api/sync` → spheres=8 habits=12 dreams=7 calendar_events=9, not QA Sphere; rev ≥ 10
- React `hydrateFromServerOnOpen` on AppShell open; thinner refuse; empty/shrink PUT still **409**
- Flutter `pullOnStart` + anti-thin (device APK retest outstanding)
- AppShell ⚙ → BackupSettingsModal: frequency `off|6h|12h|24h`; GET/PUT `/api/backup-settings` → `backup_config.json`; cron hourly tick retain 14
- Guard: `memory/tickets/C-158-vps-sot-sync/guards.md`; Client closed 2026-09-20 (`client-acceptance.md` + `client-shots/`)

## C-149 Sync save failed on laptop (W-sync-save-fix)
- React: missing rev → meta-only GET (`ensureSyncRevisionKnown`); STALE/REQUIRED → snapshot → pull → restore → **one** retry PUT
- Flutter mirror: preserve + retry once on STALE/REQUIRED
- Raw API (no retry client): missing base / stale still **409** (C-148 intact)
- Empty `calendar_events` anti-wipe still **409**; revision dance after refresh → **200** bump
- Guard: `memory/tickets/C-149-sync-save-failed-laptop/guards.md` (+ `guards-run.mjs`)

## C-01 Calendar cross-device sync (W-calendar-sync-p0)
- PUT non-empty spheres + `calendar_events: []` → **409** (no force) when server calendar non-empty
- GET `/api/sync` always includes `calendar_events` as array
- React push omits empty calendar; pull does not overwrite non-empty local with empty remote without force
- Spheres anti-wipe 409 still green
- Guard: `memory/tickets/C-01-calendar-cross-device-sync/guards.md` (+ `guards-run.mjs`)

## C-146 VPS calendar_events restore (W-calendar-vps-restore)
- LIVE VPS GET: `calendar_events` array length ≥ 9 including «Бачальса утром»
- LIVE VPS PUT empty calendar + non-empty spheres → **409**; counts stable after reject
- spheres 8 / habits 12 unchanged vs pre-restore snapshot
- Guard: `memory/tickets/C-146-vps-calendar-events-restore/guards.md` (+ `guards-run.mjs`)
- Client closed 2026-09-18 with remarks; richer work-PC set → **C-147**

## C-147 Work-PC richer calendar push (W-calendar-work-pc-push)
- After work-PC push: VPS GET `calendar_events` length reflects fuller set (if user had >9)
- Laptop pull shows same titles; anti-wipe 409 still green; spheres/habits intact
- Guard: to be added when wave starts (`memory/tickets/C-147-work-pc-calendar-richer-push/`)

## C-120…C-122 Internal calendar (W-2026-09-15-CAL-1)
- Temporal: no Google Calendar iframe / calendar.google.com links in UI
- Sync key `calendar_events` + localStorage `sputnik.calendarEvents`
- Week grid Mon–Sun, viewDate = real today; «Сегодня» restores current week
- Event hover portal: task shows day + week% + month%; habit shows read-only habit card
- Guard: `memory/tickets/C-120-internal-calendar-sot/guards.md`

## C-123…C-125 Create cascade + Cortana calendar_* (W-2026-09-15-CAL-2)
- CreateEventDialog: type → yearly → monthly → week → day OR search; habits search
- Ops `calendar_list` / `calendar_move` / `calendar_delete` via HITL (≠ gcal_*)
- Guards: C-123/guards.md, C-124/guards.md

## C-126 / C-127 Temporal crash + VPS data local (W-2026-09-15-CAL-3)
- `monthDayCount` / `calcStreak` tolerate missing `completedDays`
- Temporal refreshes spheres/habits on `sputnik-sync`
- Localhost API seeded from VPS read-only (8 spheres / 12 habits)
- Guard: `memory/tickets/C-126-temporal-black-crash/guards.md`

## C-128…C-132 Calendar UX (W-2026-09-15-CAL-4/5)
- Hover: Задача недели/месяца + Годовая цель + sphere image ⅓
- Grid: PX_PER_HOUR=104, title+description wrap, status 3 buttons
- Drag/resize 15m snap; copy/delete; day-create under week; sphere color legend
- SphereStatsChart hours/% + snapshots + Архив modal
- Guard: `memory/tickets/C-128-cal-card-hover-content-status/guards.md`


## C-139 Habit donut under trash (W-2026-09-15-VPS-CAL)
- Donut absolute under .habit-card__del; journal left of donut; name not clipped by % ring
- Guard: memory/tickets/C-139-habit-donut-under-trash/guards.md

## C-151 Calendar event kind «Мероприятие» (W-2026-09-19-CAL-EVENT-KIND)
- `CalendarEventKind` includes `'event'`; create tab «Мероприятие» title+desc → `kind:'event'` (no sphere/habit ids)
- Grid: `--cal-event: #5eb8c9` + `.cal-event--event`; `eventBg` uses `var(--cal-event)`
- Hover: event branch title+desc, no habit streak/mini-cal
- `statsBucketForEvent` returns null for `kind === 'event'`; sync key still `sputnik.calendarEvents`
- Guard: `memory/tickets/C-151-calendar-event-kind/guards.md` (+ `guards-run.mjs`)

## C-152 Create dialog fixed height + smooth scroll (same wave)
- `.cal-dialog__win` `height: min(560px, 90vh)` (not only max-height); overflow hidden flex column
- `.cal-dialog__list` + `.cal-dialog__body`: flex 1, min-height 0, overflow-y auto, scroll-behavior smooth
- Kind switch must not jump window size
- Guard: `memory/tickets/C-152-create-dialog-fixed-scroll/guards.md` (+ `guards-run.mjs`)

## C-160 Monthly goal copy + cascade +1 month (W-2026-09-28-COPY-SHIFT)
- `copyGoalAndShiftSubsequent` in `month-shift.ts`: source stays; fresh-id copy → next month; later same-yearlyGoalId goals +1
- `GoalColumn` header `button.goal-col__shift` (→) before delete ×; no toolbar «Перенести →»
- Guard: `memory/tickets/C-160-copy-shift-month-goal/guards.md` (+ `month-shift.check.ts`)

## C-161 Cortana mentor + psych portrait (W-2026-10-05-CORTANA-MENTOR)
- SYSTEM_PROMPT: боевая подруга + наставник + бережный психолог (не клинический)
- `psych_portrait.py` → `data/psych_portrait.json`; inject `PSYCH_PORTRAIT` in `system_for_turn` / `build_user_prompt`
- TG: `/portrait`, кнопка «🪞 Портрет», `загрузи портрет: …`
- Skill: `.cursor/skills/cortana-mentor/SKILL.md`
- Guard: `memory/tickets/C-161-cortana-mentor-psych/guards.md` (+ `test_c161_mentor_psych.py`)

## C-162 Cortana API password 401 (W-2026-10-05-CORTANA-API-401)
- VPS `/home/infinity/cortana_service/.env` `SPUTNIK_API_PASSWORD` must equal Docker `cortana-memory` `API_PASSWORD`
- Empty password → 401 on `/api/cortana/context`
- Guard: `memory/tickets/C-162-cortana-api-401/guards.md` (+ live dialog probe AUTH_OK)

## C-163 Client Cortana chat gate
- `client.mdc` + `client-review/SKILL.md`: Cortana wave without live chat reply → НЕ ПРИНЯТО
- Guard: `memory/tickets/C-163-client-cortana-chat-gate/guards.md`

## C-164 Coaching directives / OPERATING_PROTOCOLS
- File `cortana_service/agent/coaching_directives.md` loaded every turn via `system_for_turn()`
- SYSTEM_PROMPT bridges 18:30 / 1.5x / One Big Thing without dumping full md inline
- Guard: `memory/tickets/C-164-coaching-directives/guards.md` (+ `test_c164_coaching_directives.py`)

## C-165 Cortana voice warmth
- Default model `openai/gpt-4o`, coaching temp 0.75 (`CORTANA_LLM_TEMP`)
- Prompt: vary openings, don't recite OPERATING_PROTOCOLS verbatim
- Guard: `test_c165_c166_voice_schedule.py`

## C-166 Form schedule centered + full context
- Keyboard: «Сформировать расписание» alone on its row
- `enrich_schedule_constraints` + hard cutoff 18:30; dialog history in SessionStore
- Guard: `test_c165_c166_voice_schedule.py`

## C-167 Yearly-scoped month shift (W-2026-10-06-LIFE-OS-PILL)
- `shiftAllGoalsInYear(sphere, year, yearlyGoalId?)` moves only that yearly (+ orphans)
- `copyGoalAndShiftSubsequent` must not move other `yearlyGoalId`
- Guard: `memory/tickets/C-167-yearly-scoped-month-shift/guards.md` (`month-shift.check.ts`)

## C-168 Habits journal icon + wrapping names
- `button.habit-card__journal-btn` 32×32, no text «Журнал»; name is wrapping textarea
- Guard: `memory/tickets/C-168-habits-journal-icon-wrap/guards.md`

## C-169 Floating weeks countdown pill
- `WeeksCountdownToggle` in AppShell; drag only; birth default 1997-10-04; colors #0D0C0B/#2B2721/#E5A93C
- Guard: `memory/tickets/C-169-weeks-countdown-pill/guards.md`

## C-170 Section titles match Dreams
- `.page-head h1`: `--font-display`, 2rem, letter-spacing 0.12em
- Guard: `memory/tickets/C-170-section-titles-match-dreams/guards.md`

## C-171 Weeks pill size + age dropdown
- ×1.5, Century Gothic, red #ff5a6a for 30/N, white labels, select 30/35/40
- Guard: `memory/tickets/C-171-weeks-pill-size-dropdown/guards.md`

## C-172 Habit horizontal bar + VPS layout localhost only
- `habit-card__bar` not donut; 2×3 grid 240px gutter; no VPS deploy
- Guard: `memory/tickets/C-172-habit-hbar-vps-layout/guards.md`

## C-174 Habit bar numeric %
- `.habit-card__bar-row` + `.habit-card__pct` `{n}%`
- Guard: `memory/tickets/C-174-habit-bar-pct-label/guards.md`

## C-175 Habits scroll parity with VPS
- No `.bio { min-height: 100dvh }`; scroller overflow hidden; 2×3 + 240px gutter + h-pan
- Guard: `memory/tickets/C-175-habits-scroll-parity-vps/guards.md`

## C-176 Safe VPS static deploy
- DB backup `.bak.YYYYMMDD`; static web only; DB bytes/inode unchanged
- Guard: `memory/tickets/C-176-safe-vps-static-deploy/guards.md`
