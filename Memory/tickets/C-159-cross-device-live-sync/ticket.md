# C-159 — Cross-device live sync

| Field | Value |
|---|---|
| ID | C-159 |
| Priority | P0 |
| Area | data_sync |
| Repro | Change data in Flutter on phone and in the browser. Each client keeps its local copy until a manual push/pull or a reload. |
| Expected | Both clients automatically publish local edits and notice newer VPS revisions while open. |
| Actual | React autosaves to the VPS but only hydrates on open/manual pull. Flutter saves locally and only pushes from explicit UI actions. |

