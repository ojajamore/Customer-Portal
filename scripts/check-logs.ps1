param(
  [string]$Since = '5m',
  [switch]$All
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$backupDir = Join-Path $root 'backups'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$reviewPath = Join-Path $backupDir ('log-review-{0}.txt' -f $stamp)
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null

function Invoke-Capture {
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
    throw "Command failed (exit $code): $Executable"
  }
  return @($output | ForEach-Object { "$_" })
}

function Remove-Benign {
  param([string]$Line)
  $scrubbed = $Line -replace '\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})', ''
  $scrubbed = $scrubbed -replace '\b\d{1,2}:\d{2}:\d{2}(?:\.\d+)?\b', ''
  $scrubbed = $scrubbed -replace '\b0\.0\.0\.0\b', '<bind>'
  return ($scrubbed -replace '\b(?:\d{1,3}\.){3}\d{1,3}-microsoft-standard-WSL2\b', '<kernel>')
}

$logArgs = @('compose', 'logs', '--no-color')
if (-not $All) { $logArgs += @('--since', $Since) }
$logArgs += @('gateway', 'strapi')
$commandText = 'docker compose logs --no-color' + $(if ($All) { '' } else { " --since $Since" }) + ' gateway strapi'
$lines = @(Invoke-Capture 'docker' $logArgs)
$ipv4Pattern = '(?<![\d.])(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?:25[0-5]|2[0-4]\d|1?\d?\d)){3}(?![\d.])'
$ipv6Pattern = '(?<![:0-9A-Fa-f])(?:(?:[0-9A-Fa-f]{1,4}:){2,7}[0-9A-Fa-f]{1,4}|(?:[0-9A-Fa-f]{1,4}:){1,7}:|(?:[0-9A-Fa-f]{1,4}:){1,6}:[0-9A-Fa-f]{1,4}|::(?:[0-9A-Fa-f]{1,4}:){0,6}[0-9A-Fa-f]{1,4})(?![:0-9A-Fa-f])'

$markerLines = @($lines | Where-Object { $_ -like '*REDACTION_TEST_MARKER*' }).Count
$ipv4Lines = 0
$ipv6Lines = 0
foreach ($line in $lines) {
  $scrubbed = Remove-Benign $line
  if ($scrubbed -match $ipv4Pattern) { $ipv4Lines++ }
  if ($scrubbed -match $ipv6Pattern) { $ipv6Lines++ }
}

$failed = ($markerLines -gt 0) -or ($ipv4Lines -gt 0) -or ($ipv6Lines -gt 0)
$result = 'PASS'
if ($failed) { $result = 'FAIL' }
$review = @(
  ('timestamp={0}' -f (Get-Date).ToUniversalTime().ToString('o')),
  ('command={0}' -f $commandText),
  ('lines={0}' -f $lines.Count),
  ('redactionTestMarkerLines={0}' -f $markerLines),
  ('ipv4Lines={0}' -f $ipv4Lines),
  ('ipv6Lines={0}' -f $ipv6Lines),
  ('result={0}' -f $result)
)
$review | Set-Content -LiteralPath $reviewPath -Encoding UTF8
Write-Host ('Log review {0}; detail {1}' -f $result, $reviewPath)
if ($failed) {
  throw ('Log review failed: redactionTestMarkerLines={0} ipv4Lines={1} ipv6Lines={2}' -f $markerLines, $ipv4Lines, $ipv6Lines)
}
