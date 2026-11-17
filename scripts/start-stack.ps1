$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
& docker compose up -d
if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
}
