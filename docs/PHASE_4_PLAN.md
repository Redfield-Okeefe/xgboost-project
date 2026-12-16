# Salestra — Fase 4: final testing, interaction polish, XGBoost, and finalization

Status: plan, not implemented. Baseline main 7516f4334a054fd38f84fc5a173b8fa709e2a370; CI run 49751908978 completed success. Visual comparison against Phase 3C design and real-device checks remain separate.

## 4A — UI/UX optimization and final software testing
Preserve Salestra Retail Workspace palette, layout, routes, existing React/CSS stack and business functionality. No new large redesign.

- Motion: use CSS transitions/keyframes for drawer, dialog, notice, buttons and modest page entry. Target 120–220 ms, opacity/transform where appropriate, no decorative loops or blocked navigation; respect prefers-reduced-motion. Loading indicators only during actual pending requests. Avoid animation that shifts layout or delays feedback.
- Pop-up/dialog system: reuse Modal/Confirm, React portal as appropriate, accessible dialog names, focus trap/restore, Escape, overlay, background inert, scroll lock; desktop centered, mobile fits viewport with scrollable content and visible actions. Prevent dismissal while an important mutation is pending. Do not stack dialogs. Success/error notices should be readable and announced.
- Confirmation: logout (Ya, keluar / Tidak, tetap di sini), delete product (Ya, hapus / Tidak, batal), seed demo (Ya, muat / Tidak, batal), save imported history (explicit existing confirmation; no redundant dialog), discard unsaved form (only if dirty). No confirmation for routine navigation, filtering, or ordinary saving unless material risk. Confirm logout only when manually requested; expired session still clears automatically. Cancel changes nothing; one request per confirmation. Red destructive action, green positive non-destructive action, neutral cancel. Clear descriptions and actionable button labels.
- Validation: client and server, per-field error near input; preserve values, clear errors when corrected, focus invalid input; validate login/register, SKU/name/category, numeric price/stock/minimum, quantity <= available stock, report date order, CSV format/conflict, forecast eligibility. Do not block legitimate input beyond backend rules. Server remains authoritative; prevent double-submit and no automatic retry of ambiguous writes. Distinguish 400, 401, 409, 422, network and 5xx without exposing internals. Loading, error, empty, success states consistent.
- Test all flows and confirmation yes/no; Escape/focus/reduced motion, keyboard, desktop/tablet/mobile 1440,1280,768,390,360,320; capture screenshots of dialogs and populated pages. Keep CI using disposable DB; no test writes to Atlas. Actual phone and local-to-Atlas smoke checks separately. Fix regressions and compare screenshots against design.

## 4B — XGBoost optimization (academic scope)
Bounded chronological validation and hyperparameter search, baseline versus current XGBoost on identical holdout, add RMSE/WAPE and feature importance if justified. Keep data provenance, distinguish synthetic vs real. No guarantee of improvement, preserve previous model if tuning worse. No heavy new framework.

## 4C — Security and performance audit
Authorization, JWT, input validation, MongoDB access scope, dependency audit, API timing, browser responsiveness/bundle and Python training time. Use isolated environment; no intrusive scanning of third parties. Record actual measurements and limits.

## 4D — Finalization
Regression evidence, README, setup guide, test matrix, model evaluation notes, academic report/Bab III alignment, stable GitHub release after acceptance. Keep deployment postponed until expressly requested.

## Done criteria
All critical flow tests pass, confirmation cancellation does not mutate, validation errors visible, responsive layout free of page overflow, motion reduced setting honored, documented results and remaining limitations. No claim of visual QA or physical device pass without evidence.
