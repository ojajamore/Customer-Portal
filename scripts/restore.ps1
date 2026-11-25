param(
  [string]$Dump,
  [string]$Uploads,
  [switch]$Drill,
  [switch]$ConfirmRestore
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$backupDir = Join-Path $root 'backups'
$started = Get-Date
$drillLog = Join-Path $backupDir ('restore-drill-{0}.md' -f $started.ToString('yyyyMMdd-HHmmss'))

function Invoke-Checked {
  param(
    [string]$Executable,
    [string[]]$Arguments
  )

  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  $output = & $Executable @Arguments 2>&1
  $code = $LASTEXITCODE
  $ErrorActionPreference = $previous
  if ($code -ne 0) {
    throw ('Command failed (exit {0}): {1} {2}{3}{4}' -f `
      $code, $Executable, ($Arguments -join ' '), [Environment]::NewLine, ($output | Out-String))
  }
  return $output
}

function Show-Drill {
  Write-Host 'RESTORE DRILL PROCEDURE (no changes made)'
  Write-Host '1. Take a fresh backup: .\scripts\backup.ps1'
  Write-Host '2. Pick a matching db-<stamp>.dump and uploads-<stamp>.tar.gz pair in backups\.'
  Write-Host '3. Dry announcement: .\scripts\restore.ps1 -Drill'
  Write-Host '4. With approval, run: .\scripts\restore.ps1 -Dump backups\db-<stamp>.dump -Uploads backups\uploads-<stamp>.tar.gz -ConfirmRestore'
  Write-Host '5. The script stops only strapi and gateway, restores PostgreSQL with --clean --if-exists, overlays uploads, restarts services and runs smoke-test.ps1.'
  Write-Host "6. Record timings and gaps in $drillLog (template path; not created until the drill is approved)."
  Write-Host 'Live drill not run; pending user approval.'
  Write-Host 'Forbidden: docker compose down -v, Docker Desktop Reset/Clean/Purge, removing yvos_postgres_data or yvos_private_uploads.'
}

if ($Drill -or -not $ConfirmRestore) {
  Show-Drill
  return
}

if (-not $Dump -or -not $Uploads) {
  Show-Drill
  throw 'Pass -Dump and -Uploads together with -ConfirmRestore.'
}

$dumpItem = Get-Item -LiteralPath $Dump
$uploadsItem = Get-Item -LiteralPath $Uploads
if ($dumpItem.Length -lt 1024) {
  throw "Dump is too small to restore: $($dumpItem.FullName)"
}
if ($uploadsItem.Length -lt 100) {
  throw "Uploads archive is too small to restore: $($uploadsItem.FullName)"
}

$postgresRunning = Invoke-Checked 'docker' @('inspect', '-f', '{{.State.Running}}', 'yvos-postgres')
if ("$postgresRunning".Trim() -ne 'true') {
  throw 'yvos-postgres is not running; refusing to restore.'
}

Invoke-Checked 'docker' @('compose', 'stop', 'strapi', 'gateway')

$stampUtc = $started.ToUniversalTime().ToString('yyyyMMddTHHmmssZ')
$tempDump = '/tmp/yvos-restore-{0}.dump' -f $stampUtc
try {
  Invoke-Checked 'docker' @('cp', $dumpItem.FullName, "yvos-postgres:$tempDump")
  $restoreCmd = 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists {0}' -f $tempDump
  Invoke-Checked 'docker' @('exec', 'yvos-postgres', 'sh', '-c', $restoreCmd)
} finally {
  Invoke-Checked 'docker' @('exec', 'yvos-postgres', 'rm', '-f', $tempDump)
}

$archiveMount = '{0}:/archive.tar.gz:ro' -f $uploadsItem.FullName.Replace('\', '/')
$pinnedAlpine = 'alpine:3.22@sha256:49340b346798875b5592e5d420241f2f9cfba5f47e62ebb1446a1b34734e898f'
Invoke-Checked 'docker' @('run', '--rm', '-v', 'yvos_private_uploads:/data', '-v', $archiveMount, $pinnedAlpine, 'sh', '-c', 'tar xzf /archive.tar.gz -C /data')

Invoke-Checked 'docker' @('compose', 'up', '-d', 'strapi', 'gateway')
& (Join-Path $PSScriptRoot 'smoke-test.ps1')
Write-Host "Restore complete. Drill log template: $drillLog"
