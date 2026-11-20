# PostgreSQL cutover plan — Sputnik server

## Current state (after W-2026-09-01-PG-1)

| Layer | Storage |
|-------|---------|
| Flutter local | SQLite (Drift) — unchanged |
| Node sync API | `STORAGE_MODE`: sqlite \| dual-write \| postgres |
| Proposals HITL | SQLite primary; mirrored to PG in dual-write |

## Phases

### Phase 1 — Schema + dual-write (this wave) ✅

1. Backup `sputnik_data.db` → `.bak.YYYYMMDD`
2. `docker compose -f docker-compose.postgres.yml up -d`
3. Set `DATABASE_URL=postgres://sputnik:sputnik_dev@127.0.0.1:5432/sputnik`
4. `npm run pg:migrate`
5. `npm run pg:import` (one-time SQLite → PG)
6. `STORAGE_MODE=dual-write` + `STORAGE_READ=sqlite` on localhost

### Phase 2 — Validation (before cutover)

- Row counts: `sync_data` keys match SQLite
- Proposals + audit_log counts match
- Guards green: `npm test`
- Client acceptance on localhost

### Phase 3 — Cutover (requires Client + explicit «да»)

1. `STORAGE_READ=postgres` (read from PG, still dual-write)
2. Monitor 24–48h: no drift, no 409 sync wipes
3. `STORAGE_MODE=postgres` (PG only writes)
4. Keep SQLite backup on disk; do not delete

### Phase 4 — VPS (explicit user approval only)

- Docker PG volume + existing `memory_storage` + `sputnik_data.db` backup
- Never recreate backend container without both data volumes

## Rollback

1. `STORAGE_MODE=sqlite`
2. Restore from `.bak.YYYYMMDD` if needed
3. PG data remains for inspection via MCP read-only

## MCP inspection

Copy `.cursor/postgres.env.example` → `.cursor/postgres.env`:

```
POSTGRES_URI=postgres://sputnik_readonly:sputnik_dev@127.0.0.1:5432/sputnik
```

Create read-only role on server before prod use.
