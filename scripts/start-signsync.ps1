# Runs SignSync on this PC as one program: the backend serves the built app.
# Usage (from the SignSync folder):  npm start     or     .\scripts\start-signsync.ps1
#   -Build      rebuild the app even if the last build looks current
#   -Port 8100  use another port (default 8000; stop the dev backend first if it uses 8000)
#   -NoBrowser  do not open the browser
# Press Ctrl+C in this window to stop SignSync. See DEPLOYMENT.md.
param(
  [int]$Port = 8000,
  [switch]$Build,
  [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $root 'Backend'
$frontendDir = Join-Path $root 'Frontend'
$dist = Join-Path $frontendDir 'dist'
$url = "http://127.0.0.1:$Port"

$python = @(
  (Join-Path $root '.venv-gru\Scripts\python.exe'),
  (Join-Path $backendDir '.venv\Scripts\python.exe')
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $python) { throw 'No Python environment found (.venv-gru or Backend\.venv). See DEPLOYMENT.md, "First-time setup".' }

$busy = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
if ($busy) { throw "Port $Port is already in use (PID $($busy[0].OwningProcess)). Stop the dev servers or run with -Port 8100." }

# Rebuild when asked, when there is no build, or when any source file is newer than it.
$index = Join-Path $dist 'index.html'
$needsBuild = $Build -or -not (Test-Path $index)
if (-not $needsBuild) {
  $built = (Get-Item $index).LastWriteTimeUtc
  $newer = Get-ChildItem -Recurse -File (Join-Path $frontendDir 'src'), (Join-Path $frontendDir 'public') |
    Where-Object { $_.LastWriteTimeUtc -gt $built } | Select-Object -First 1
  $needsBuild = [bool]$newer
}
if ($needsBuild) {
  if (-not (Test-Path (Join-Path $frontendDir 'node_modules'))) {
    Write-Host 'Installing frontend dependencies (first run)...' -ForegroundColor Yellow
    Push-Location $frontendDir; npm ci; $code = $LASTEXITCODE; Pop-Location
    if ($code -ne 0) { throw 'npm ci failed.' }
  }
  Write-Host 'Building the app...' -ForegroundColor Yellow
  # Same-origin addresses: the page, the API and the recognition socket share one port.
  $env:VITE_API_BASE_URL = '/api'
  $env:VITE_WS_URL = '/ws/translate'
  $env:VITE_USE_MOCKS = 'false'
  $env:VITE_USE_MOCK_CAMERA = 'false'
  $env:VITE_USE_MOCK_SPEECH = 'false'
  Push-Location $frontendDir; npm run build; $code = $LASTEXITCODE; Pop-Location
  if ($code -ne 0) { throw 'The app build failed; see the messages above.' }
}

$env:SIGNSYNC_SERVE_FRONTEND = 'true'
$env:SIGNSYNC_FRONTEND_DIST = $dist
$env:SIGNSYNC_CORS_ORIGINS = ConvertTo-Json -InputObject @($url, "http://localhost:$Port") -Compress

Write-Host "SignSync -> $url   (Ctrl+C to stop)" -ForegroundColor Cyan
$server = Start-Process -FilePath $python -NoNewWindow -PassThru -WorkingDirectory $root -ArgumentList @(
  '-m', 'uvicorn', 'app.main:app', '--app-dir', $backendDir, '--host', '127.0.0.1', '--port', $Port)
try {
  # Open the browser once the server answers (model loading can take a while).
  $deadline = (Get-Date).AddSeconds(120)
  $ready = $false
  while (-not $ready -and (Get-Date) -lt $deadline -and -not $server.HasExited) {
    try { $ready = (Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 "$url/health").StatusCode -eq 200 } catch { Start-Sleep -Milliseconds 500 }
  }
  if (-not $ready) { throw 'SignSync did not start. Check the messages above.' }
  if (-not $NoBrowser) { Start-Process $url }
  Wait-Process -Id $server.Id
} finally {
  if ($server -and -not $server.HasExited) { taskkill /PID $server.Id /T /F | Out-Null }
  Write-Host 'SignSync stopped.' -ForegroundColor Yellow
}
