# Backend security update 1.1.1

Pin Mongoose 9.13.6 to address the MongoDB driver advisories GHSA-qmhq-mh7j-xr7c, GHSA-77w5-j825-v4qm and GHSA-c5cf-gf4q-92vj. Node.js >=20.19 is required. Verify the resolved driver with `npm ls mongoose mongodb` and `npm audit --omit=dev`. CI now blocks high/critical backend runtime dependency findings. The existing isolated replica-set integration and Python tests must pass before deployment.

Startup errors now identify the failing stage and sanitized error name/code/syscall without printing the URI or credentials. No data migration or model change is intended. Do not run the integration test against production Atlas. Keep the existing local .env private. After pulling main, run npm install in backend, npm run check, npm audit, then npm run dev and check /api/health. The repository does not yet track a lockfile; exact Mongoose version is pinned but transitive reproducibility requires a generated, verified lockfile in a follow-up.
