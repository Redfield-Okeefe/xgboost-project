# Salestra cloud deployment

Only deploy the `xgboost-project` Worker. Never change the account-wide workers.dev subdomain or BNR Academy resources.

Salestra cloud uses the same MongoDB Atlas database as local development. The Uppcoder backend keeps its protected environment variables. The Worker relays only /api requests to the fixed Salestra Uppcoder backend and does not cache API responses. Local development remains unchanged.

From the repository root on branch `deploy/uppcoder`:

```bash
npm --prefix frontend install
VITE_API_URL=/api VITE_PAGES_BUILD=false npm --prefix frontend run build
node --test cloudflare/salestra-api.test.mjs
npx wrangler deploy
```

PowerShell:

```powershell
npm --prefix frontend install
$env:VITE_API_URL='/api'
$env:VITE_PAGES_BUILD='false'
npm --prefix frontend run build
node --test cloudflare/salestra-api.test.mjs
npx wrangler deploy
Remove-Item Env:VITE_API_URL, Env:VITE_PAGES_BUILD
```

Check /api/health on the Salestra public Worker. Expect database connected and python ready. Unauthenticated protected routes must remain unauthorized. Test login and a prediction using your own Salestra account. Direct browser requests to the separate Uppcoder origin are not required by the cloud build. Do not put MongoDB credentials or JWT secrets in the frontend or Git.

## Automatic deployment

Cloudflare Workers Builds is connected to `Redfield-Okeefe/xgboost-project` and deploys pushes to `main`. The build command is:

```bash
npm --prefix frontend install --no-audit --no-fund && node --test cloudflare/salestra-api.test.mjs && VITE_API_URL=/api VITE_PAGES_BUILD=false npm --prefix frontend run build -- --base /
```

Deploy command: `npx wrangler deploy`. Root directory: `/`. The public Worker address remains https://xgboost-project.bnr-futsal.workers.dev/ until an independent custom domain is configured. The temporary Pages project was removed. The account-wide subdomain must not be changed because BNR Academy uses it. Uppcoder backend deployment is separate from Workers Builds.
