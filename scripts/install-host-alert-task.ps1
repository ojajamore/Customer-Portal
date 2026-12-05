$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$script = Join-Path $root 'scripts/host-alert.ps1'
$installer = Join-Path $root 'scripts/install-host-alert-task.ps1'
$manual = 'powershell.exe -NoProfile -ExecutionPolicy Bypass -File "{0}"' -f $installer
$principal = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()

if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Host 'Run this in an elevated PowerShell (Run as Administrator):'
  Write-Host $manual
  return
}

$action = New-ScheduledTaskAction `
  -Execute 'conhost.exe' `
  -Argument ('--headless powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "{0}"' -f $script)
$trigger = New-ScheduledTaskTrigger `
  -Once -At (Get-Date).AddMinutes(5) `
  -RepetitionInterval (New-TimeSpan -Minutes 5) `
  -RepetitionDuration (New-TimeSpan -Days 3650)
$settings = New-ScheduledTaskSettingsSet `
  -Hidden `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -RestartCount 3 `
  -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 5)

Register-ScheduledTask `
  -TaskName 'YourVoiceOurShelves-HostAlert' `
  -Action $action `
  -Trigger $trigger `
  -Settings $settings `
  -Description 'Check tailnet, containers and healthz every 5 minutes; email on state change' `
  -Force | Select-Object TaskName, State

schtasks /query /tn 'YourVoiceOurShelves-HostAlert' /v /fo list
