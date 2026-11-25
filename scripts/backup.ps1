param(
  [switch]$ListUploads
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$backupDir = Join-Path $root 'backups'
$logPath = Join-Path $backupDir 'backup.log'
$pinnedAlpine = 'alpine:3.22@sha256:49340b346798875b5592e5d420241f2f9cfba5f47e62ebb1446a1b34734e898f'
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null

function Write-Log {
  param([string]$Message)
  $now = Get-Date
  $line = '{0} | {1} | {2}' -f $now.ToUniversalTime().ToString('o'), $now.ToString('o'), $Message
  Add-Content -LiteralPath $logPath -Value $line
  Write-Host $line
}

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

function Show-UploadsArchive {
  param([string]$ArchivePath)
  $archiveMount = '{0}:/archive.tar.gz:ro' -f $ArchivePath.Replace('\', '/')
  return Invoke-Checked 'docker' @('run', '--rm', '-v', $archiveMount, $pinnedAlpine, 'tar', 'tzf', '/archive.tar.gz')
}

if ($ListUploads) {
  $latest = Get-ChildItem -LiteralPath $backupDir -Filter 'uploads-*.tar.gz' -File |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
  if (-not $latest) {
    throw "No uploads archive found in $backupDir."
  }
  Show-UploadsArchive $latest.FullName | ForEach-Object { Write-Host $_ }
  return
}

$started = Get-Date
$stamp = $started.ToString('yyyyMMdd-HHmmss')
$stampUtc = $started.ToUniversalTime().ToString('yyyyMMddTHHmmssZ')
$dumpPath = Join-Path $backupDir "db-$stamp.dump"
$uploadsPath = Join-Path $backupDir "uploads-$stamp.tar.gz"
Write-Log ('Backup start local={0} utc={1} stamp={2}' -f `
  $started.ToString('o'), $started.ToUniversalTime().ToString('o'), $stampUtc)

if ((Test-Path -LiteralPath $dumpPath) -or (Test-Path -LiteralPath $uploadsPath)) {
  throw "Refusing to overwrite an existing backup stamped $stamp."
}

$tempDump = '/tmp/yvos-backup-{0}.dump' -f $stampUtc
try {
  $pgDump = 'pg_dump -U "$POSTGRES_USER" -Fc -f {0} "$POSTGRES_DB"' -f $tempDump
  Invoke-Checked 'docker' @('exec', 'yvos-postgres', 'sh', '-c', $pgDump)
  Invoke-Checked 'docker' @('cp', "yvos-postgres:$tempDump", $dumpPath)
} finally {
  Invoke-Checked 'docker' @('exec', 'yvos-postgres', 'rm', '-f', $tempDump)
}

$dumpItem = Get-Item -LiteralPath $dumpPath
if ($dumpItem.Length -lt 1024) {
  throw "Dump is too small to be usable: $dumpPath ($($dumpItem.Length) bytes)."
}
Write-Log "Dump $dumpPath bytes=$($dumpItem.Length)"

$verifyDump = '/tmp/yvos-verify-{0}.dump' -f $stampUtc
try {
  Invoke-Checked 'docker' @('cp', $dumpPath, "yvos-postgres:$verifyDump")
  $listing = Invoke-Checked 'docker' @('exec', 'yvos-postgres', 'pg_restore', '--list', $verifyDump)
  if (-not ($listing | Where-Object { "$_" -match 'TABLE' })) {
    throw "Dump listing contains no tables: $dumpPath"
  }
} finally {
  Invoke-Checked 'docker' @('exec', 'yvos-postgres', 'rm', '-f', $verifyDump)
}
Write-Log "Dump listing verified for $dumpPath"

$backupMount = '{0}:/backup' -f $backupDir.Replace('\', '/')
$tarCreate = 'tar czf /backup/{0} -C /data .' -f (Split-Path -Leaf $uploadsPath)
Invoke-Checked 'docker' @('run', '--rm', '-v', 'yvos_private_uploads:/data:ro', '-v', $backupMount, $pinnedAlpine, 'sh', '-c', $tarCreate)
$uploadsItem = Get-Item -LiteralPath $uploadsPath
if ($uploadsItem.Length -lt 100) {
  throw "Uploads archive is too small: $uploadsPath ($($uploadsItem.Length) bytes)."
}
$entries = Show-UploadsArchive $uploadsPath
if ($entries.Count -lt 1) {
  throw "Uploads archive lists no files: $uploadsPath"
}
Write-Log "Uploads $uploadsPath bytes=$($uploadsItem.Length) entries=$($entries.Count)"

$rclone = Get-Command rclone -ErrorAction SilentlyContinue
if (-not $rclone) {
  Write-Log 'SKIP offsite: rclone is not installed. Configure an encrypted remote r2crypt for bucket yvos-backups, then rerun.'
} else {
  $remotes = Invoke-Checked 'rclone' @('listremotes') | ForEach-Object { "$_" }
  if (-not ($remotes -match '^r2crypt:')) {
    Write-Log 'SKIP offsite: rclone remote r2crypt: is not configured. Configure it for bucket yvos-backups, then rerun.'
  } else {
    Invoke-Checked 'rclone' @('copy', $backupDir, 'r2crypt:yvos-backups', '--include', "db-$stamp.dump", '--include', "uploads-$stamp.tar.gz") | Out-Null
    $remoteList = Invoke-Checked 'rclone' @('ls', 'r2crypt:yvos-backups', '--include', "db-$stamp.dump", '--include', "uploads-$stamp.tar.gz")
    Write-Log ('Offsite copy verified: {0}' -f ($remoteList -join '; '))
  }
}

$cutoff = (Get-Date).AddDays(-14)
Get-ChildItem -LiteralPath $backupDir -File | ForEach-Object {
  if ($_.Name -in @('.DO_NOT_DELETE', 'backup.log')) {
    return
  }
  if ($_.LastWriteTime -lt $cutoff) {
    Write-Log "Prune $($_.FullName)"
    Remove-Item -LiteralPath $_.FullName -Force
  }
}

foreach ($path in @($dumpPath, $uploadsPath)) {
  if (-not (Test-Path -LiteralPath $path)) {
    throw "Expected backup file missing after prune: $path"
  }
}
Write-Log 'Backup complete.'
