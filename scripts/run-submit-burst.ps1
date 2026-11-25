param(
  [string]$BaseUrl = 'http://127.0.0.1:8090',
  [string]$HostHeader = 'localhost',
  [string]$K6 = 'k6'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$script = Join-Path $root 'scripts/k6-submit-burst.js'
$oldBaseUrl = $env:BASE_URL
$oldHostHeader = $env:HOST_HEADER

try {
  $env:BASE_URL = $BaseUrl
  $env:HOST_HEADER = $HostHeader
  & $K6 'run' $script
  if ($LASTEXITCODE -ne 0) {
    throw "k6 failed (exit $LASTEXITCODE)."
  }
} finally {
  $env:BASE_URL = $oldBaseUrl
  $env:HOST_HEADER = $oldHostHeader
}
