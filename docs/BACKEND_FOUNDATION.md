# Backend foundation v1.1.0

Main only. Prototype is unchanged. MongoDB is retained; Hostless is the target for the backend, Cloudflare for the frontend.

## Development
Use MongoDB Atlas Free (M0) or an isolated local MongoDB replica set. Standalone MongoDB is intentionally rejected because multi-document transactions require a replica set. Existing docker-compose.yml and data volumes are untouched.
For local Docker: from repository root run `docker compose -f docker-compose.dev.yml up -d --wait`. New loopback port 27018, new volume. Do not use down -v on your development database.
For Atlas: create an isolated project/cluster, a database user with readWrite on arunika_dev (or arunika_staging for cloud), and allow only the required connection IPs. Use the connection string with database name and TLS; keep credentials in private environment variables.
Backend: copy backend/.env.example to backend/.env only if absent; set MONGO_URI, random JWT_SECRET (node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"), and PYTHON_BIN. Replace the example JWT secret, never commit it. Install Node packages and Python dependencies; run npm run dev from backend. On Windows use a Python venv and PYTHON_BIN=.venv/Scripts/python.exe.
Health GET /api/health checks database connectivity and startup Python dependency readiness. GET /api/health/live checks HTTP liveness. Startup validates MongoDB topology and prepares indexes. One model training at a time per backend process.
Demo data: 6 products, 180 complete historical days ending yesterday, 1,080 historical rows, 14 sample transactions today plus 6 daily aggregates. Existing accounts are not reseeded. Sales of demo products remain demo. Current legacy mixed data is not automatically migrated or cleaned.
## Hostless
Connect GitHub repository Redfield-Okeefe/xgboost-project, main branch, working directory /backend, Dockerfile build, container port 5000, HTTP health check /api/health. Dockerfile includes Node and Python; no external ML API. Configure NODE_ENV=production, PORT=5000, MONGO_URI (Atlas staging), JWT_SECRET (unique random secret), FRONTEND_URL=https://xgboost-project.bnr-futsal.workers.dev, DEMO_MODE=false; enable demo only in isolated staging. Set TRUST_PROXY_HOPS only after verifying the proxy topology. Check plan resources and available outbound IPs before configuring Atlas network access; avoid global IP allowlist. Do not put credentials in GitHub or frontend variables.
After backend health succeeds, set Cloudflare frontend build VITE_API_URL=https://<actual-hostless-domain>/api and redeploy. Confirm CORS and authentication before opening staging. No cloud provisioning is performed by this commit.
## Tests
GitHub Actions Backend integration uses an isolated Docker replica set and unique disposable test DB, Python XGBoost tests, concurrent requests, rollback, account isolation and frontend build. No production database is touched. Check actual CI status before release.
