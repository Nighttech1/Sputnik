# C-160: sync without navigation; intentional shrink

Chain: Backend (server.js + sync-section-versions.js), Frontend (sync.ts + AppShell.tsx + ObjectivesPage.tsx), Tester (isolated protocol tests + production build), Deployer (backup, publish code only, smoke).

Remove automatic navigation/reload. Defer remote apply during open dialogs/cards, active inputs or pending local writes. Announce remote apply as an event to refresh React state without remounting the shell.

Expose SHA-256 section versions on GET and accepted PUT. A shrink, including empty section, is permitted only with the matching previous server section version plus the existing revision gate. Legacy clients retain anti-wipe guards. Preserve local writes across polls; never silently rebase a stale full dump to a new revision. Track local dirty state across reloads. First safe hydration records versions; old installations with unsaved edits must not acquire deletion authority for unseen data.

Acceptance: no automatic reload; dirty/editing local state untouched by polling; matching section version permits deletion; mismatched/missing proof refuses shrink; stale revision still refused. Deploy requires tests and backup; no user data edited by agent.
