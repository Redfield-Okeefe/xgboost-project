# Non-mutating smoke check; does not register users, seed, or delete data.
$ErrorActionPreference = 'Stop'
$api = 'http://127.0.0.1:5000/api'
$live = Invoke-RestMethod "$api/health/live" -TimeoutSec 10
$health = Invoke-RestMethod "$api/health" -TimeoutSec 15
if (!$live.ok -or !$health.ok -or $health.database -ne 'connected' -or $health.python -ne 'ready') { throw 'Backend readiness failed.' }
$web = Invoke-WebRequest 'http://localhost:5173/' -UseBasicParsing -TimeoutSec 10
if ($web.StatusCode -ne 200) { throw 'Frontend HTTP check failed.' }
Write-Host 'PASS: frontend HTTP, backend liveness, MongoDB ping and Python startup check.'
Write-Host 'This does not validate the authenticated browser flow or actual forecasting.'
