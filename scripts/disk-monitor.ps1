param(
  [string]$AlpineImage = 'alpine:3.22@sha256:49340b346798875b5592e5d420241f2f9cfba5f47e62ebb1446a1b34734e898f',
  [int]$UsagePercentOverride = -1,
  [long]$VolumeBytesOverride = 0,
  [switch]$ForceAlert
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$backupDir = Join-Path $root 'backups'
$statePath = Join-Path $backupDir 'disk-monitor-state.json'
$logPath = Join-Path $backupDir 'disk-monitor.log'
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null

function Import-EnvFile {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) { return }
  foreach ($line in (Get-Content -LiteralPath $Path)) {
    if ($line -match '^\s*(#|$)') { continue }
    if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$') {
      $key = $Matches[1]
      $value = $Matches[2]
      if ($value.Length -ge 2) {
        $first = $value.Substring(0, 1)
        if ((($first -eq '"') -or ($first -eq "'")) -and $value.EndsWith($first)) {
          $value = $value.Substring(1, $value.Length - 2)
        }
      }
      if (-not (Test-Path -Path "env:$key")) {
        Set-Item -Path "env:$key" -Value $value
      }
    }
  }
}

function Write-MonitorLog {
  param([string]$Message)
  $line = '{0} | {1}' -f (Get-Date).ToUniversalTime().ToString('o'), $Message
  Add-Content -LiteralPath $logPath -Value $line
  Write-Host $line
}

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

function Get-DockerUsage {
  param(
    [string]$Image,
    [string]$Command
  )
  return Invoke-Capture 'docker' @('run', '--rm', '-v', 'yvos_private_uploads:/data:ro', $Image, 'sh', '-c', $Command)
}

function Send-DiskAlert {
  param(
    [string]$Subject,
    [string]$Body
  )

  $smtpHost = $env:SMTP_HOST
  $smtpUser = $env:SMTP_USER
  $to = $env:ALERT_EMAIL_TO
  $from = $env:ALERT_EMAIL_FROM
  if (-not $from) { $from = $smtpUser }
  if (-not $smtpHost -or -not $to -or -not $from) {
    Write-MonitorLog 'Alert skipped: SMTP destination not configured.'
    return
  }

  $port = 587
  if ($env:SMTP_PORT -match '^\d+$') { $port = [int]$env:SMTP_PORT }
  $message = New-Object System.Net.Mail.MailMessage
  $message.From = New-Object System.Net.Mail.MailAddress($from)
  $message.To.Add($to)
  $message.Subject = $Subject
  $message.Body = $Body
  $client = New-Object System.Net.Mail.SmtpClient($smtpHost, $port)
  $client.EnableSsl = $port -ne 25
  $client.Timeout = 10000
  if ($smtpUser) {
    $client.Credentials = New-Object System.Net.NetworkCredential($smtpUser, $env:SMTP_PASSWORD)
  }
  try {
    $client.Send($message)
    Write-MonitorLog 'Alert email sent.'
  } catch {
    Write-MonitorLog 'Alert email send failed.'
  } finally {
    $client.Dispose()
    $message.Dispose()
  }
}

Import-EnvFile (Join-Path $root '.env')

$budgetMb = 5120
if ($env:DISK_BUDGET_MB -match '^\d+$') { $budgetMb = [int]$env:DISK_BUDGET_MB }
$thresholdBytes = [long][math]::Floor($budgetMb * 1MB * 0.70)

$usedBytes = [long]0
$usagePercent = 0
$overridden = ($UsagePercentOverride -ge 0) -or ($VolumeBytesOverride -gt 0)
if ($overridden) {
  Write-MonitorLog 'Docker measurement skipped because overrides were supplied.'
  if ($VolumeBytesOverride -gt 0) { $usedBytes = $VolumeBytesOverride }
  if ($UsagePercentOverride -ge 0) { $usagePercent = $UsagePercentOverride }
} else {
  $duLines = @(Get-DockerUsage $AlpineImage 'du -sb /data')
  $duLine = @($duLines | Where-Object { $_ -match '^\s*\d+\s' })[0]
  if (-not $duLine -or $duLine -notmatch '(\d+)') { throw 'Could not measure yvos_private_uploads usage.' }
  $usedBytes = [long]$Matches[1]
  $dfLines = @(Get-DockerUsage $AlpineImage 'df -P /data')
  $dfLine = @($dfLines | Where-Object { $_ -match '\d+%' })[0]
  if (-not $dfLine -or $dfLine -notmatch '(\d+)%') { throw 'Could not measure filesystem use percent.' }
  $usagePercent = [int]$Matches[1]
}

$usedMib = [math]::Round($usedBytes / 1MB, 1).ToString('F1', [System.Globalization.CultureInfo]::InvariantCulture)
$thresholdMib = [math]::Round($thresholdBytes / 1MB, 1).ToString('F1', [System.Globalization.CultureInfo]::InvariantCulture)
Write-MonitorLog ('usage usedMiB={0} thresholdMiB={1} fsPercent={2}' -f $usedMib, $thresholdMib, $usagePercent)

$alerting = ($usedBytes -ge $thresholdBytes) -or ($usagePercent -ge 70)
if ($ForceAlert) { $alerting = $true }
$previousAlerting = $false
$hasState = Test-Path -LiteralPath $statePath
if ($hasState) {
  try {
    $previous = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
    $previousAlerting = [bool]$previous.alerting
  } catch {
    $previousAlerting = $false
  }
}

if (-not $ForceAlert -and $hasState -and ($alerting -eq $previousAlerting)) {
  Write-MonitorLog 'No disk threshold transition; no alert sent.'
  return
}

$body = 'yvos_private_uploads usedMiB={0} thresholdMiB={1} fsPercent={2} No customer data included.' -f $usedMib, $thresholdMib, $usagePercent
if ($alerting) {
  Send-DiskAlert -Subject '[YVOS] Disk threshold reached' -Body $body
} else {
  Send-DiskAlert -Subject '[YVOS] Disk usage recovered' -Body $body
}

if (-not $ForceAlert) {
  $state = [ordered]@{
    alerting = $alerting
    updatedAt = (Get-Date).ToUniversalTime().ToString('o')
  }
  $state | ConvertTo-Json | Set-Content -LiteralPath $statePath -Encoding UTF8
}
