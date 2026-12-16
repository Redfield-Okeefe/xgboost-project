# Salestra — Fase 3C: Business Features & Responsive Redesign

Status: rancangan sebelum implementasi. Basis: main 23ee9e4746b6bfd14818b6ebacb3a129faa9b5ae. Fase 3D digabung ke 3C. CI 3B: https://github.com/Redfield-Okeefe/xgboost-project/actions/runs/49750259957

## Scope
Aplikasi akademik untuk pemilik UMKM. Pertahankan React/Vite, Express, MongoDB Atlas, XGBoost, React Router, Axios, Lucide dan Recharts. Frontend dan backend lokal, Atlas cloud; tidak deploy, tidak menyentuh prototype, tidak mengubah data Atlas saat development/test. Tidak menambah pembayaran, multi-cabang, multi-item invoice atau fitur enterprise tanpa kebutuhan. Tidak mengubah metodologi XGBoost 3A/3B.

## Referensi desain
- https://github.com/satnaing/shadcn-admin (MIT): shell, navigasi, pola tabel/filter dan dialog.
- https://github.com/tabler/tabler (MIT): kepadatan data, whitespace, hierarchy dan status inventori.
- https://github.com/tremorlabs/tremor (Apache-2.0): chart, tooltip, hierarchy metrik dan legenda.
- https://github.com/saleor/saleor-dashboard (BSD-3-Clause): domain katalog dan order.
- https://www.w3.org/TR/WCAG22/ : kontras, reflow, keyboard, fokus.
Referensi pola saja, bukan clone; tulis komponen sendiri. Jika kode pihak ketiga kelak digunakan, dokumentasikan asal dan pertahankan notice lisensinya.

## Visual direction: Salestra / Retail Workspace
Light-first, forest green + warm-neutral. Hindari gradients dekoratif, glassmorphism, shadow tebal, pill/uppercase berlebih, kartu bertumpuk, angka KPI palsu, badge AI tanpa fungsi. Tidak ada perubahan tema dark pada lingkup awal.
Tokens:
- canvas #F6F7F4, surface #FFFFFF, text #18251F, muted #52635A, border #DDE4DE
- brand #176B4B, brand-hover #11533A, soft #E7F2EB; primary white on brand
- warning #8A4B08 on #FFF1D9, danger #B42318 on #FEECE9, info #245A92 on #EAF2FB
- system font stack (no network font dependency), body 14–16px, secondary >=12px, page title 26–30px, KPI 24–30px, tabular-nums
- spacing 4/8/12/16/24/32; radius 8 controls and 12 panels; subtle border; no decorative shadows; icon 18–20.
- focus visible; reduced motion; 44px touch targets preferred. No status indicated solely by color.

## Responsive shell
>=1200: sidebar 224px, topbar 64px, main padding 24–32px, content max 1440px. Four KPI in a single strip; chart 2/3 and top products 1/3; recent transactions full width. At 768–1199: compact shell / drawer below 1024, KPI two columns, content stacked as required. <768: header 56–64px, menu button + page title + account avatar, drawer with overlay, close, focus restore, Escape; no persistent bottom nav. Padding 16px (12 at narrow). KPI two columns only if all numbers fit; otherwise one. Product/transaction lists become compact cards or labeled rows; horizontal overflow only inside genuinely wide tables. At 320 CSS px no page overflow. Long SKU/invoice can wrap. No fake click affordances. Modal forms on desktop and full-width/near-full-screen at mobile; visible actions and focus trap.
Navigation: Ringkasan, Produk & Stok, Transaksi, Laporan, Prediksi, Pengaturan; retain route URLs. Remove decorative research card. Brand Salestra consistent (title, auth, app shell, footer, settings); preserve attribution and academic disclosure in settings.

## Screen contract
- Auth: simple form, wordmark, optional restrained desktop illustration built from existing chart geometry; mobile form only. Login/register, toggle password, validation and error; no external stock photos. 
- Dashboard: 30-day revenue/units, stock/product metrics; explicit period; chart 30/90/180, products top, low stock action and recent sales. Loading/empty/error separate (do not show false zero KPI on failure). Demo seed under compact action only when eligible, with confirmation. Distinguish historical data from invoice totals.
- Products: search and stock filter, table desktop / list mobile, product SKU + stock + price + action. Add/edit form, inline validation and confirmation for deletion; preserve 409 for products with history. Stock changes are not automatically purchase transactions.
- Transactions: keep one product per invoice, select/search product, available stock, quantity and total, submit with pending lock and success receipt; refresh list, guard against repeat clicks; keep atomic write and avoid stale updates. No automatic retry of uncertain POST.
- Reports: separate tabs/sections for invoices and daily history import. Server-side date/search filtering and paginated invoice listing; same filter semantics for transaction CSV; count/sums correspond to all matching invoices, not just visible page. Keep existing GET /sales response compatibility (new endpoint or explicit opt-in). History export separate and labeled. Preserve CSV preview, validation, duplicate rules, confirmation and source. Clearly distinguish real vs demo and invoice vs daily totals.
- Forecast: product/horizon form, source and last date, loading, one-step and horizon metrics distinct, actual/prediction chart, estimates table, baseline and unavailable state; no invented confidence/accuracy. Keep same backend forecast protocol and saved results.
- Settings: account and factual connection status; keep academic/system info compact; no false live indicator.
- Shared: semantic buttons, keyboard accessible menu/modal, explicit cancel/save, error inside modal, disabled while pending, focus restoration, retry on read failures, toast/status accessible. Preserve auth route and token behavior.

## Implementation sequence
1. Freeze baseline: record main commit and CI; no branch prototype changes. 
2. Build reusable design tokens/shell/shared UI; rebrand app; auth and responsive navigation.
3. Refactor business pages using screen contract; targeted backend report filter/pagination, validations and tests (do not break old API).
4. Run CI and browser regression with isolated disposable database; capture desktop 1440x900, 1280x720; tablet 768x1024; mobile 390x844, 360x800, 320 CSS px. Check keyboard/escape/focus, no horizontal document overflow, 44px touch target intent, contrast and loading/empty/error states. Include actual navigation, CRUD, exact sales totals, stock conflict, export/import and 7/14/30 forecast checks where dataset permits.
5. Compare actual screenshots with layout contract, fix discrepancies, record evidence. GitHub CI passing does not certify local browser visuals. User pulls main to VS Code; physical phone check requires controlled LAN configuration separately because API currently binds loopback. Do not expose local services publicly.

## Acceptance / done gate
- existing 3A/3B and prototype flow regression remains green; no Atlas changes made by tests.
- labels and brand consistent, no decorative AI copy, no placeholder data represented as actual.
- sidebar usable desktop/mobile, no page overflow at 320–1440, no clipped money values; tables/card rows preserve access to all actions.
- filters and exports are coherent; dashboard scope clear; stock and invoice integrity remain atomic.
- screenshot evidence at agreed widths and browser interactions; document anything untested. No claim of final visual QA until rendered tests actually run.
- no cloud deployment. Commit code only after design is accepted for implementation.
