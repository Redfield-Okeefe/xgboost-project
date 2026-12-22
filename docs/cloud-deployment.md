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

## Public Salestra hostname

Use https://salestra.pages.dev/ as the public address. Cloudflare Pages project `salestra` is a thin service-binding entrypoint to Worker `xgboost-project` (production). All paths are forwarded, including static assets and /api; it does not redirect browsers to the Worker hostname or duplicate the frontend build.

The Pages project production branch is `deploy/uppcoder`. Its production and preview service binding is `SALESTRA` -> `xgboost-project` (production), with fail-open disabled. The advanced-mode script is `cloudflare/pages-alias/_worker.js`; route configuration includes `/*` and excludes nothing. It was deployed via the Cloudflare Pages direct upload API (empty static manifest). Ordinary updates only require deploying the existing Salestra Worker; the Pages address automatically uses that Worker. Keep the account-wide workers.dev subdomain and BNR resources unchanged.
