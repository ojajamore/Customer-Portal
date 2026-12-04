param(
  [switch]$TestAlert,
  [switch]$ForceDown
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$backupDir = Join-Path $root 'backups'
$statePath = Join-Path $backupDir 'host-alert-state.json'
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null

function Get-TailscalePath {
  $command = Get-Command 'tailscale' -ErrorAction SilentlyContinue
  if ($command) { return $command.Source }
  $candidates = @(
    (Join-Path $env:ProgramFiles 'Tailscale\tailscale.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Tailscale\tailscale.exe'),
    (Join-Path $env:LOCALAPPDATA 'Tailscale\tailscale.exe')
  )
  foreach ($candidate in $candidates) {
    if ($candidate -and (Test-Path -LiteralPath $candidate)) { return $candidate }
  }
  return $null
}

$script:TailscaleExe = Get-TailscalePath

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

function Invoke-Capture {
  param(
    [string]$Executable,
    [string[]]$Arguments
  )
  if (-not (Get-Command $Executable -ErrorAction SilentlyContinue)) {
    throw "Command unavailable: $Executable"
  }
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

function Test-Check {
  param([scriptblock]$Probe)
  try {
    return [bool](& $Probe)
  } catch {
    return $false
  }
}

function Test-TailscaleState {
  if (-not $script:TailscaleExe) { return $false }
  $text = (Invoke-Capture $script:TailscaleExe @('status', '--json') | Out-String)
  try {
    $data = $text | ConvertFrom-Json
  } catch {
    return $false
  }
  return ($data.BackendState -eq 'Running')
}

function Test-TailscaleFunnel {
  if (-not $script:TailscaleExe) { return $false }
  $text = (Invoke-Capture $script:TailscaleExe @('funnel', 'status') | Out-String)
  if ($text -match '(?i)funnel\s+is\s+off|no serve config|not\s+enabled|disabled') { return $false }
  if ($text -match '(?i)funnel\s+on|available on the internet') { return $true }
  return $false
}

function Test-TailscaleServe {
  if (-not $script:TailscaleExe) { return $false }
  $text = (Invoke-Capture $script:TailscaleExe @('serve', 'status') | Out-String)
  if ($text -match '(?i)no serve config|serve\s+is\s+off|not\s+enabled|disabled') { return $false }
  if ($text -match '(?i)serve\s+on|available within your tailnet|\(tailnet only\)') { return $true }
  return [bool]($text -match '(?m)^\s*(?:https?://|--|\|)')
}

function Test-ContainerHealth {
  param([string]$Name)
  $text = (Invoke-Capture 'docker' @('inspect', '-f', '{{.State.Health.Status}}', $Name) | Out-String)
  return ($text.Trim() -eq 'healthy')
}

function Test-GatewayHealth {
  $text = (Invoke-Capture 'curl.exe' @('-sS', '-o', 'NUL', '-w', '%{http_code}', 'http://127.0.0.1:8090/healthz') | Out-String)
  return ($text.Trim() -eq '200')
}

function Send-HostAlert {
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
    Write-Host 'Alert skipped: SMTP destination not configured.'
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
    Write-Host 'Alert email sent.'
  } catch {
    Write-Host 'Alert email send failed.'
  } finally {
    $client.Dispose()
    $message.Dispose()
  }
}

Import-EnvFile (Join-Path $root '.env')

$checks = [ordered]@{
  tailscale = Test-Check { Test-TailscaleState }
  funnel = Test-Check { Test-TailscaleFunnel }
  serve = Test-Check { Test-TailscaleServe }
  gateway = Test-Check { Test-ContainerHealth 'yvos-gateway' }
  strapi = Test-Check { Test-ContainerHealth 'yvos-strapi' }
  healthz = Test-Check { Test-GatewayHealth }
}

foreach ($entry in $checks.GetEnumerator()) {
  $state = 'DOWN'
  if ($entry.Value) { $state = 'UP' }
  Write-Host ('{0}={1}' -f $entry.Key, $state)
}

if ($TestAlert) {
  Send-HostAlert -Subject '[YVOS] Host alert TEST' -Body 'Test alert from host-alert.ps1. No service state changed.'
  return
}

$down = (@($checks.Values | Where-Object { -not $_ }).Count -gt 0) -or $ForceDown
$previousDown = $false
$hasState = Test-Path -LiteralPath $statePath
if ($hasState) {
  try {
    $previous = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
    $previousDown = [bool]$previous.down
  } catch {
    $previousDown = $false
  }
}

if ($hasState -and ($down -eq $previousDown)) {
  Write-Host 'No host state transition; no alert sent.'
  return
}

$failed = @($checks.GetEnumerator() | Where-Object { -not $_.Value } | ForEach-Object { $_.Key })
if ($ForceDown) { $failed += 'forced-down' }
if ($down) {
  $subject = '[YVOS] Host DOWN'
  $body = 'Checks failed: {0}{1}No customer data included.' -f ($failed -join ', '), [Environment]::NewLine
} else {
  $subject = '[YVOS] Host RECOVERED'
  $body = 'All host checks are UP. No customer data included.'
}

Send-HostAlert -Subject $subject -Body $body
$state = [ordered]@{
  down = $down
  updatedAt = (Get-Date).ToUniversalTime().ToString('o')
}
$state | ConvertTo-Json | Set-Content -LiteralPath $statePath -Encoding UTF8
