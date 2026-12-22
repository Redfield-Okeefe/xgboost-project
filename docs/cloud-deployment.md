# Salestra cloud deployment

Production uses the **Salestra** Cloudflare account, Worker `xgboost-project`, and only the `main` branch of `Redfield-Okeefe/xgboost-project`.

- Frontend: https://xgboost-project.salestra.workers.dev/
- Health check: https://xgboost-project.salestra.workers.dev/api/health
- Backend: Uppcoder (Express + Python/XGBoost).
- Database: MongoDB Atlas `salestra_dev`, shared between local and cloud.

Do not change the Default account, its workers.dev subdomain, or BNR Academy resources. The Worker relays same-origin /api requests to the fixed Salestra Uppcoder backend without caching API responses. Keep database credentials and JWT secrets exclusively in backend environment configuration. Local development remains unchanged.

## Automatic frontend deployment

Cloudflare Workers Builds is connected to `Redfield-Okeefe/xgboost-project`, with production branch `main` and root directory `/`.

Build command:

```bash
npm --prefix frontend install --no-audit --no-fund && VITE_API_URL=/api VITE_PAGES_BUILD=false npm --prefix frontend run build
```

Deploy command: `npx wrangler deploy`.

Vite must create `frontend/dist` before deployment. The explicit VITE variables override local frontend configuration for the cloud build. Push changes to `main` to trigger a frontend build.

## Manual frontend deployment (only if needed)

Use an authenticated Wrangler session authorized for the Salestra account. Verify the target with `npx wrangler whoami` and explicitly set `CLOUDFLARE_ACCOUNT_ID` to the Salestra account ID before deploying. Never deploy to the Default account.

From the repository root on `main`:

```bash
npm --prefix frontend install --no-audit --no-fund
node --test cloudflare/salestra-api.test.mjs
VITE_API_URL=/api VITE_PAGES_BUILD=false npm --prefix frontend run build
CLOUDFLARE_ACCOUNT_ID=d44a132f6bf9fd14b7e4e2adb688991a npx wrangler deploy
```

PowerShell:

```powershell
npm --prefix frontend install --no-audit --no-fund
node --test cloudflare/salestra-api.test.mjs
$env:VITE_API_URL='/api'
$env:VITE_PAGES_BUILD='false'
npm --prefix frontend run build
$env:CLOUDFLARE_ACCOUNT_ID='d44a132f6bf9fd14b7e4e2adb688991a'
npx wrangler deploy
Remove-Item Env:VITE_API_URL, Env:VITE_PAGES_BUILD, Env:CLOUDFLARE_ACCOUNT_ID
```

## Backend updates and verification

Uppcoder backend deployment is separate from Cloudflare Workers Builds. Keep its existing protected `backend/.env` and startup script; use the same `salestra_dev` database as local development. A frontend deployment does not restart or update Uppcoder automatically.

Check the public Worker health endpoint for `ok: true`, `database: connected`, and `python: ready`. Unauthenticated protected routes must remain unauthorized. Test login, transactions and predictions using an authorized Salestra account; a healthy endpoint alone does not establish end-to-end functionality.
