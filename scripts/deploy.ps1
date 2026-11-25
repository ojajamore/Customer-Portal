$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root

function Invoke-Checked {
  param(
    [string]$Executable,
    [string[]]$Arguments
  )
  & $Executable @Arguments
  if ($LASTEXITCODE -ne 0) {
    throw "Deploy step failed (exit $LASTEXITCODE): $Executable $($Arguments -join ' ')"
  }
}

Write-Host 'Deploy step 1/5: compose config check'
Invoke-Checked 'docker' @('compose', 'config', '-q')

Write-Host 'Deploy step 2/5: backup'
& (Join-Path $PSScriptRoot 'backup.ps1')

Write-Host 'Deploy step 3/5: build'
Invoke-Checked 'docker' @('compose', 'build')

Write-Host 'Deploy step 4/5: up -d'
Invoke-Checked 'docker' @('compose', 'up', '-d')

Write-Host 'Deploy step 5/5: smoke test'
& (Join-Path $PSScriptRoot 'smoke-test.ps1')

Write-Host 'Deploy complete.'
