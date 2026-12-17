# Salestra 4B Implementation Plan
**Goal:** Ship all eight approved changes as one coherent update.
**Architecture:** Incremental CSS and React hooks, owner-scoped transactional demo and normalized unique key, existing API architecture.
**Tech Stack:** React, Vite, Express, Mongoose, MongoDB, XGBoost.
**Spec:** docs/superpowers/specs/2026-12-17-salestra-4b-design.md

- Backend: test normalized names, 90-day fixture counts and invoice/aggregate reconciliation; add partial index and legacy conflict check. Preserve legacy data and use atomic inserts for demo.
- Frontend: local Inter font; central theme; collapsible desktop and independent mobile navigation; input/file/date CSS; reduced-motion support. Idle deadline stored across reload and tabs; test warning and expiration.
- API: split dashboard load from trend filters; parallel aggregation, index owner/date, cancel obsolete requests; separate long-running training/export/demo timeouts.
- Verify: backend unit tests/syntax; frontend build; responsive browser smoke tests and existing CI regression. Document setup and limits.
