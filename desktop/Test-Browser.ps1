$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)
Push-Location frontend
try {
    npm install --no-audit --no-fund
    if ($LASTEXITCODE) { throw "Instalasi frontend gagal." }
    $vite = Start-Process node -ArgumentList "node_modules/vite/bin/vite.js","--host","localhost","--port","5173","--strictPort" -PassThru
    for ($i = 0; $i -lt 40; $i++) {
        try { Invoke-WebRequest http://localhost:5173 -TimeoutSec 2 | Out-Null; break }
        catch { Start-Sleep -Seconds 1 }
    }
} finally { Pop-Location }
try {
    $process = Start-Process "$PSScriptRoot/publish/SalestraLab.exe" -ArgumentList "--browser-smoke" -WorkingDirectory (Get-Location).Path -PassThru
    if (-not $process.WaitForExit(240000)) { $process.Kill(); throw "Batas waktu browser." }
    if ($process.ExitCode -ne 0) { throw "Uji browser gagal dengan kode $($process.ExitCode)." }
} finally {
    if (Test-Path "$env:TEMP/salestra-browser.log") { Get-Content "$env:TEMP/salestra-browser.log" }
    if ($env:GITHUB_ACTIONS -eq "true" -and $process.ExitCode -eq 0) {
        foreach ($tag in @("pilih","pantau")) {
            $shot = "$env:TEMP/lab-$tag.jpg"
            if (Test-Path $shot) {
                $data = [Convert]::ToBase64String([IO.File]::ReadAllBytes($shot))
                for ($i=0; $i -lt $data.Length; $i+=4096) {
                    Write-Output ("lab-" + $tag + " " + $data.Substring($i,[Math]::Min(4096,$data.Length-$i)))
                }
            }
        }
    }
    if (!$vite.HasExited) { $vite.Kill() }
}
