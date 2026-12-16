# Run from any directory: powershell -ExecutionPolicy Bypass -File .\scripts\setup-local.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
function Invoke-Checked {
    param([string]$Command, [string[]]$Arguments)
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Command failed (exit $LASTEXITCODE)." }
}
$node = Get-Command node -ErrorAction Stop
Get-Command npm.cmd -ErrorAction Stop | Out-Null
$version = & node -p "process.versions.node"
if ($LASTEXITCODE -ne 0 -or ([version]$version -lt [version]'20.19.0')) { throw 'Install Node.js 22 LTS (minimum 20.19).' }
Push-Location (Join-Path $root 'backend')
try {
    if (!(Test-Path '.venv/Scripts/python.exe')) {
        if (Get-Command py -ErrorAction SilentlyContinue) { Invoke-Checked py @('-3.12','-m','venv','.venv') }
        else { Invoke-Checked python @('-m','venv','.venv') }
    }
    Invoke-Checked '.\.venv\Scripts\python.exe' @('-m','pip','install','-r','ml/requirements.txt','pytest')
    Invoke-Checked '.\.venv\Scripts\python.exe' @('-c','import numpy, pandas, sklearn, xgboost; print(xgboost.__version__)')
    Invoke-Checked npm.cmd @('install','--no-audit','--no-fund')
    if (!(Test-Path '.env')) {
        $secret = & node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
        if ($LASTEXITCODE -ne 0 -or !$secret) { throw 'JWT generation failed.' }
        (Get-Content '.env.example' -Raw).Replace('GANTI_DENGAN_SECRET_ACAK_MINIMAL_32_KARAKTER',$secret) | Set-Content '.env' -Encoding ascii
        Write-Host 'Created backend/.env. Replace PASSWORD_URL_ENCODED with your encoded Atlas password.'
    } else { Write-Host 'Existing backend/.env preserved. Check MONGO_URI, MONGO_DB_NAME=salestra_dev, and PYTHON_BIN.' }
} finally { Pop-Location }
Push-Location (Join-Path $root 'frontend')
try {
    Invoke-Checked npm.cmd @('install','--no-audit','--no-fund')
    if (!(Test-Path '.env')) { Copy-Item '.env.example' '.env' }
    else { Write-Host 'Existing frontend/.env preserved. Check VITE_API_URL.' }
} finally { Pop-Location }
Write-Host 'Setup finished. Fill backend/.env, then run backend and frontend in separate terminals.'
