# Guards — C-159

## Implemented

- Flutter auto-sync is gated by `sync_has_pulled_once`.
- Flutter fingerprints exclude `sync_*` metadata, preventing a push loop.
- Flutter remote pulls still pass through empty/thinner/stale-revision guards.
- React polling uses `hydrateFromServerOnOpen`, which applies only accepted VPS revisions.
- Manual Pull/Push controls remain available.

## Verification

| Check | Result |
|---|---|
| React `npm run build` | PASS |
| Dart formatter on changed sync service | PASS |
| C-155 static anti-wipe guards | PASS for source checks; runtime portion requires local API on `127.0.0.1:3099` |
| Production `GET /health` | PASS, read-only |
| Production `GET /api/sync` | PASS, read-only; revision 101, spheres 8, habits 12, dreams 7, calendar 95 |
| Production web release | PASS; active release `20261112200842-9eafaa0c`, title `Sputnik Life OS` |
| Flutter full build/analyze | Toolchain stalled before diagnostics in this environment |

## Production gate

VPS web files were changed after explicit user acceptance. The database was backed up by the publish helper and no database rows were changed.

