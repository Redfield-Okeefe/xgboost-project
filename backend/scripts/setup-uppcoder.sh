#!/usr/bin/env bash
# Salestra Uppcoder setup; runs only on the user's Uppcoder container.
# Never commit .env or include database credentials in command arguments.
set -Eeuo pipefail
set +x
umask 077

APP=/home/uppcoder/app
MANUAL=/home/uppcoder/salestra-deploy
EXPECTED_IP="${1:-}"
fail() { printf '%s\n' "$*" >&2; exit 1; }

[[ -f "$APP/pixi.toml" ]] || fail "Run this inside the existing Uppcoder Express container."
[[ "$EXPECTED_IP" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "Pass the verified Atlas allowlisted Uppcoder IPv4 address."
IP=$(curl -4 -fsS --max-time 15 https://api.ipify.org) || fail "Cannot verify outbound IP."
[[ "$IP" == "$EXPECTED_IP" ]] || fail "Uppcoder outbound IP is $IP; update Atlas allowlist before continuing."

is_salestra() {
  local path="$1" remote
  [[ -f "$path/backend/src/index.js" && -f "$path/backend/package.json" ]] || return 1
  remote=$(git -C "$path" remote get-url origin 2>/dev/null) || return 1
  [[ "$remote" == *Redfield-Okeefe/xgboost-project* ]]
}
if is_salestra "$APP"; then
  ROOT="$APP"
elif is_salestra "$MANUAL"; then
  ROOT="$MANUAL"
  printf '%s\n' "Using manual clone; dashboard Pull will not update this copy."
else
  fail "Salestra repository not found. Do not delete or reset either folder."
fi
BACKEND="$ROOT/backend"
ENV_FILE="$BACKEND/.env"
PYTHON="$APP/.pixi/envs/web-express/bin/python"
cd "$APP"
printf 'Deployment source: %s\n' "$BACKEND"
git -C "$ROOT" --no-pager log -1 --format='%h %s'
pixi run -e web-express node --version
pixi run -e web-express npm --version
pixi run -e web-express python -c 'import sys,numpy,pandas,sklearn,xgboost; assert sys.version_info[:2]==(3,12); assert xgboost.__version__=="3.4.1"; print("Python/XGBoost ready:", xgboost.__version__)'
[[ -x "$PYTHON" ]] || fail "Expected Pixi Python executable not found."
pixi run -e web-express npm --prefix "$BACKEND" install --omit=dev --no-audit --no-fund
pixi run -e web-express npm --prefix "$BACKEND" run check

if [[ ! -e "$ENV_FILE" ]]; then
  printf '%s\n' "Use the same MongoDB Atlas connection string as your local backend. Do not paste it into chat."
  read -r -s -p 'MongoDB URI (hidden): ' URI </dev/tty
  printf '\n'
  [[ "$URI" == mongodb://salestra_app:* || "$URI" == mongodb+srv://salestra_app:* ]] || fail "Expected URI using salestra_app."
  [[ ! "$URI" =~ [[:space:]\#] && "$URI" != *'<'* && "$URI" != *'>'* ]] || fail "URI contains unencoded characters or placeholders. URL-encode the password."
  HOSTS="${URI##*@}"
  HOSTS="${HOSTS%%/*}"
  HOSTS="${HOSTS%%\?*}"
  [[ "$HOSTS" == salestra-cluster.swnmyyc.mongodb.net || "$HOSTS" == ac-eyntqve-shard-00-00.swnmyyc.mongodb.net:27017,ac-eyntqve-shard-00-01.swnmyyc.mongodb.net:27017,ac-eyntqve-shard-00-02.swnmyyc.mongodb.net:27017 ]] || fail "Expected the Salestra Atlas cluster; verify URI."
  SECRET=$(pixi run -e web-express node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))')
  [[ "$SECRET" =~ ^[0-9a-f]{64}$ ]] || fail "Could not generate JWT secret."
  (set -o noclobber; printf '%s\n' "NODE_ENV=production" "PORT=8000" "MONGO_URI=$URI" "MONGO_DB_NAME=salestra_dev" "JWT_SECRET=$SECRET" "FRONTEND_URL=http://localhost:5173,http://127.0.0.1:5173" "PYTHON_BIN=$PYTHON" "DEMO_MODE=false" "ATLAS_AUTO_IP=false" > "$ENV_FILE")
  unset URI SECRET
  printf '%s\n' "Created protected .env (no secrets displayed)."
else
  printf '%s\n' "Existing .env retained; validating without displaying values."
fi
chmod 600 "$ENV_FILE"
# Validate the selected configuration before starting; never print secrets.
pixi run -e web-express node - "$BACKEND" "$PYTHON" <<'NODE'
const fs = require('node:fs');
const path = require('node:path');
const backend = process.argv[2];
const python = process.argv[3];
const dotenv = require(path.join(backend,'node_modules','dotenv'));
const env = dotenv.parse(fs.readFileSync(path.join(backend,'.env')));
const required = {NODE_ENV:'production', MONGO_DB_NAME:'salestra_dev', PYTHON_BIN:python, DEMO_MODE:'false'};
const invalid = Object.keys(required).filter(k => env[k] !== required[k]);
if (env.PORT && env.PORT !== '8000') invalid.push('PORT');
if (env.ATLAS_AUTO_IP === 'true') invalid.push('ATLAS_AUTO_IP');
if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) invalid.push('JWT_SECRET');
if (!env.FRONTEND_URL) invalid.push('FRONTEND_URL');
const uri = env.MONGO_URI || '';
const hosts = uri.slice(uri.lastIndexOf('@')+1).split(/[/?]/)[0];
const expected = ['salestra-cluster.swnmyyc.mongodb.net','ac-eyntqve-shard-00-00.swnmyyc.mongodb.net:27017,ac-eyntqve-shard-00-01.swnmyyc.mongodb.net:27017,ac-eyntqve-shard-00-02.swnmyyc.mongodb.net:27017'];
if (!/^mongodb(?:\+srv)?:\/\/salestra_app:[^@]+@/.test(uri) || !expected.includes(hosts) || /[<>\s#]/.test(uri)) invalid.push('MONGO_URI');
if (invalid.length) {
  console.error('Existing configuration needs attention (names only): '+invalid.join(', '));
  process.exit(1);
}
console.log('Configuration verified: salestra_dev, production, demo disabled.');
NODE

START="$APP/startup-app.sh"
TMP=$(mktemp "$APP/.salestra-startup.XXXXXX")
trap 'rm -f -- "$TMP"' EXIT
printf '#!/usr/bin/env bash\nset -e\ncd %q\nexec npm start\n' "$BACKEND" > "$TMP"
chmod 700 "$TMP"
if [[ -e "$START" ]] && ! cmp -s "$TMP" "$START"; then
  # Never overwrite unexpected user startup code.
  if grep -qx 'exec npm start' "$START" && grep -Eq '^cd /home/uppcoder/(app|salestra-deploy)/backend$' "$START" && [[ $(wc -l < "$START") -eq 4 ]]; then
    cp -p "$START" "$START.backup.$(date +%Y%m%d-%H%M%S)"
    mv "$TMP" "$START"
  else
    fail "Existing startup-app.sh differs; retained unchanged. Review it before restarting."
  fi
elif [[ ! -e "$START" ]]; then
  mv "$TMP" "$START"
fi
printf '%s\n' "Startup configured. Restarting only the Express framework."
if ! supervisorctl restart framework; then
  fail "Startup configured, but Supervisor restart failed. Run 'supervisorctl restart framework' directly in the interactive Uppcoder terminal, then verify /api/health returns database: connected and python: ready."
fi
for i in {1..20}; do
  if HEALTH=$(curl -fsS --max-time 3 http://127.0.0.1:8000/api/health 2>/dev/null) &&
    printf '%s' "$HEALTH" | pixi run -e web-express node -e 'try { const h=JSON.parse(require("node:fs").readFileSync(0,"utf8")); process.exit(h.ok === true && h.database === "connected" && h.python === "ready" && typeof h.version === "string" && h.version.length > 0 ? 0 : 1); } catch { process.exit(1); }'; then
    printf '%s\n' "$HEALTH"
    printf '%s\n' "Salestra database and Python health verified."
    exit 0
  fi
  sleep 3
done
supervisorctl status framework || true
fail "Salestra health check not ready (HTTP status alone is insufficient). Inspect supervisorctl tail framework stderr (redact secrets)."
