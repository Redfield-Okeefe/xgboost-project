# Cloudflare Workers Static Assets

Worker: xgboost-project
Production branch: main

Cloudflare build settings (repository root):
- Root directory: /
- Build command: npm --prefix frontend install --no-audit --no-fund && VITE_PAGES_BUILD=true npm --prefix frontend run build -- --base /
- Deploy command: npx wrangler deploy

The root wrangler.jsonc points to frontend/dist, not the uncompiled frontend source. It preserves the existing Worker name and enables SPA routing. GitHub Pages builds remain separate.

Set VITE_API_URL to a real HTTPS backend ending with /api in the Cloudflare build variables when the backend is ready, then redeploy. Without this variable, the frontend displays a preview warning and login/registration are disabled rather than calling localhost from a public site. Do not store secrets in VITE_* variables. Express must allow the Worker origin in FRONTEND_URL.

This is a frontend-only deployment. Node.js, Python XGBoost, and MongoDB require separate hosting. Do not deploy the source directory as static assets.
