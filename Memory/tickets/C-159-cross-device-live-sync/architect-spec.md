# Architecture spec — C-159

## Goal

Make the existing VPS sync revision the common source of truth while preserving offline-first storage and all anti-wipe/stale-revision guards.

## In scope

- Flutter: observe local database writes, debounce an automatic push, and poll for newer server revisions.
- React: poll for newer server revisions while the app is open.
- Tests for debounce/poll wiring and build/type checks.

## Out of scope

- Changing the data model or conflict semantics.
- Removing manual Pull/Push controls.
- Any direct production data mutation.

## Contract

- Existing `syncRevision`/`baseRevision` protocol remains authoritative.
- Local writes remain local-first; remote application is marked so it does not trigger a push loop.
- Polling is best-effort and must never replace local data on a failed/empty/thinner response.

## Acceptance criteria

1. A Flutter repository/database write schedules one debounced push after a successful prior pull.
2. A Flutter client polls the server while the main shell is open and applies only an accepted newer dump.
3. React polls while open and applies only an accepted newer dump.
4. Existing anti-zero, richer-local, stale-revision and 409 behavior remains green.
5. Flutter tests and React build pass.

