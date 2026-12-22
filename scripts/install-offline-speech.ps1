# Offline speech-to-text for the Live microphone (owner 2026-12-17).
# Installs faster-whisper into the Python the backend runs with (SignSync\.venv-gru, else Backend\.venv; or -Python) and downloads the Whisper model to the Hugging Face cache.
# base is always downloaded too: it writes the live words, and without it the backend reports Whisper as not available.
# Run once while online. Afterwards the SignSync server transcribes speech with no internet.
#
#   powershell -ExecutionPolicy Bypass -File scripts\install-offline-speech.ps1                 # base (~145 MB)
#   powershell -ExecutionPolicy Bypass -File scripts\install-offline-speech.ps1 -Model small    # better Filipino (~480 MB)
#   powershell -ExecutionPolicy Bypass -File scripts\install-offline-speech.ps1 -Model medium   # final pass to try on a GPU (~1.5 GB)
#   powershell -ExecutionPolicy Bypass -File scripts\install-offline-speech.ps1 -Cuda -Model small  # NVIDIA GPU (plan E1)
#
# The backend uses the most accurate model downloaded (small, then base) for the final pass; medium only with
# SIGNSYNC_WHISPER_FINAL_MODEL=medium. Restart the backend after installing.
#
# -Cuda (plan E1, deployment PC): also pip-installs NVIDIA cuBLAS 12 (~0.6 GB) into the same Python, so Whisper
# runs on the GPU without the CUDA Toolkit (Backend\app\speech.py finds it). Needs an NVIDIA driver with CUDA 12
# support. Ends with the backend's cuda_check(): cuda_devices should be 1 or more and every dll true.
# Steps: DEPLOYMENT.md, "Whisper on the GPU (deployment PC)".
param([ValidateSet('base', 'small', 'medium')][string]$Model = 'base', [string]$Python = '', [switch]$Cuda)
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
if ($Cuda) {
  # CTranslate2 4.9 (faster-whisper's engine) is built for CUDA 12 and needs only cuBLAS. It no longer uses cuDNN,
  # whose current versions do not support the GTX 1050 Ti (Pascal).
  & $python -m pip install 'nvidia-cublas-cu12'
  if ($LASTEXITCODE -ne 0) { throw 'pip install of the NVIDIA library failed' }
}
foreach ($name in @('base', $Model) | Select-Object -Unique) {
  & $python -c "from faster_whisper import download_model; print(download_model('$name'))"
  if ($LASTEXITCODE -ne 0) { throw "Download of the Whisper model '$name' failed" }
}
if ($Cuda) {
  Write-Host 'GPU check (Backend\app\speech.py cuda_check):'
  Push-Location $backend
  try {
    & $python -c "import json; from app import speech; print(json.dumps(speech.cuda_check(), indent=2))"
    if ($LASTEXITCODE -ne 0) { Write-Warning 'The GPU check could not run; see the error above.' }
  } finally { Pop-Location }
}
Write-Host "Offline speech ready (models: $((@('base', $Model) | Select-Object -Unique) -join ', ')). Restart the SignSync backend."
