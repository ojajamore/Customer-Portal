# Generates a .env with fresh secrets from .env.example.
# Run once per environment:  .\scripts\new-env.ps1
# Refuses to overwrite an existing .env unless -Force is passed.
param([switch]$Force)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$example = Join-Path $root ".env.example"
$target = Join-Path $root ".env"

if (-not (Test-Path -LiteralPath $example)) {
  throw ".env.example not found at $example"
}
if ((Test-Path -LiteralPath $target) -and -not $Force) {
  Write-Host ".env already exists - refusing to overwrite. Use -Force if you really mean it." -ForegroundColor Yellow
  exit 1
}

function New-Secret {
  $bytes = New-Object byte[] 32
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  [Convert]::ToBase64String($bytes)
}

$secrets = @{
  "POSTGRES_PASSWORD"          = New-Secret
  "STRAPI_API_TOKEN_SALT"      = New-Secret
  "STRAPI_ADMIN_JWT_SECRET"    = New-Secret
  "STRAPI_TRANSFER_TOKEN_SALT" = New-Secret
  "STRAPI_JWT_SECRET"          = New-Secret
  "STRAPI_ENCRYPTION_KEY"      = New-Secret
}
$appKeys = (1..4 | ForEach-Object { New-Secret }) -join ","

$out = foreach ($line in (Get-Content -LiteralPath $example -Encoding UTF8)) {
  if ($line -match '^([A-Z0-9_]+)=REPLACE_WITH_RANDOM_SECRET$') {
    $key = $Matches[1]
    if ($secrets.ContainsKey($key)) { "$key=$($secrets[$key])" } else { $line }
  }
  elseif ($line -match '^([A-Z0-9_]+)=KEY_ONE,KEY_TWO,KEY_THREE,KEY_FOUR$') {
    "$($Matches[1])=$appKeys"
  }
  else { $line }
}

[System.IO.File]::WriteAllLines($target, $out, (New-Object System.Text.UTF8Encoding($false)))

$leftover = Select-String -LiteralPath $target -Pattern 'REPLACE_WITH_' | ForEach-Object { $_.Line }
Write-Host "Wrote $target" -ForegroundColor Green
if ($leftover) {
  Write-Host "Still needs a real value:" -ForegroundColor Yellow
  $leftover | ForEach-Object { Write-Host "  $_" }
}
