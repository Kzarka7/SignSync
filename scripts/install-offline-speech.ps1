# Offline speech-to-text for the Live microphone (owner 2026-12-17).
# Installs faster-whisper into the Python the backend runs with (SignSync\.venv-gru, else Backend\.venv; or -Python) and downloads one Whisper model to the Hugging Face cache.
# Run once while online. Afterwards the SignSync server transcribes speech with no internet.
#
#   powershell -ExecutionPolicy Bypass -File scripts\install-offline-speech.ps1            # base (~145 MB)
#   powershell -ExecutionPolicy Bypass -File scripts\install-offline-speech.ps1 -Model small  # better Filipino (~480 MB)
#
# With -Model small, also set SIGNSYNC_WHISPER_MODEL=small in Backend\.env. Restart the backend after installing.
param([ValidateSet('base', 'small')][string]$Model = 'base', [string]$Python = '')
$ErrorActionPreference = 'Stop'
$backend = Join-Path $PSScriptRoot '..\Backend'
$python = $Python
if (-not $python) {
  $python = @((Join-Path $PSScriptRoot '..\.venv-gru\Scripts\python.exe'), (Join-Path $backend '.venv\Scripts\python.exe')) |
    Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $python -or -not (Test-Path $python)) { throw 'No backend Python found; pass -Python <path to python.exe>' }
Write-Host "Using $python"
& $python -m pip install -r (Join-Path $backend 'requirements-speech.txt')
if ($LASTEXITCODE -ne 0) { throw 'pip install failed' }
& $python -c "from faster_whisper import download_model; print(download_model('$Model'))"
if ($LASTEXITCODE -ne 0) { throw 'Model download failed' }
Write-Host "Offline speech ready (model: $Model). Restart the SignSync backend."
