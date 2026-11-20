# Verification — 2026-11-15

- React production build passed.
- Playwright `scripts/test-sync-editing.cjs`: editing defers hydration, dirty local defers hydration, deletion of last habit sends empty array + baseline proof, stale PUT is not retried and preserves dirty state.
- `test-api.cjs` executes the actual PUT route with isolated in-memory storage: empty legacy/wrong proof rejected; matching version permits last deletion; stale revision rejected.
- Production backend source compared with local: only ticket changes differed before replacement.
- Database backed up with SQLite backup API before backend release; web publish also backed up database.
- Backend backup: `/var/backups/sputnik/sync-fix-YRKO8Y8s`.
- Web release: `20261115091906-74228cac`.
- Production read-only GET after release: revision 141, spheres 8, habits 12, dreams 7, calendar 95; all five section version tokens present; health OK.

## Remaining limits

Conflicting edits from two devices are intentionally rejected, not silently rebased. Local changes remain marked dirty. This ticket does not implement a conflict-resolution UI or automatic three-way merge. Deletions failed under the old protocol may need repeating after loading the new client and a successful safe hydration. Flutter still uses the legacy protocol and its guards; this release targets production React web.
