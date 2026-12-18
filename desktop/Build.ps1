$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)
$destination = Join-Path $PSScriptRoot "publish"
if (Test-Path $destination) { throw "Folder desktop/publish sudah ada. Pindahkan folder tersebut dahulu." }
dotnet publish desktop/SalestraLab.csproj -r win-x64 -c Release --self-contained true -o $destination
if ($LASTEXITCODE) { throw "Build WPF gagal." }
$archive = Join-Path $env:TEMP "salestra-py-$([Guid]::NewGuid()).zip"
Invoke-WebRequest https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip -OutFile $archive
if ((Get-FileHash $archive -Algorithm SHA256).Hash -ne "4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3") { throw "Hash Python berbeda." }
$py = Join-Path $destination "python"
Expand-Archive -LiteralPath $archive -DestinationPath $py
Remove-Item -LiteralPath $archive
Copy-Item desktop/python312._pth $py -Force
Copy-Item desktop/BACA-DULU.txt $destination
python -m pip install --no-compile --only-binary=:all: --target "$py/Lib/site-packages" -r desktop/runtime.txt
if ($LASTEXITCODE) { throw "Instalasi mesin Python gagal." }
& "$py/python.exe" -B -m testing_lab.live "$((Get-Location).Path)" --mode custom --out "$env:TEMP/lab-$([Guid]::NewGuid())"
if ($LASTEXITCODE) { throw "Pengujian mesin gagal." }
$process = Start-Process "$destination/SalestraLab.exe" -ArgumentList "--smoke" -PassThru
if (-not $process.WaitForExit(180000)) { $process.Kill(); throw "Pengujian desktop melewati batas waktu." }
if ($process.ExitCode -ne 0) { throw "Pengujian desktop gagal dengan kode $($process.ExitCode)." }
