$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$script = Join-Path $root 'scripts/disk-monitor.ps1'
$installer = Join-Path $root 'scripts/install-disk-monitor-task.ps1'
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
  -Once -At (Get-Date).AddHours(1) `
  -RepetitionInterval (New-TimeSpan -Hours 1) `
  -RepetitionDuration (New-TimeSpan -Days 3650)
$settings = New-ScheduledTaskSettingsSet `
  -Hidden `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -RestartCount 3 `
  -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 15)

Register-ScheduledTask `
  -TaskName 'YourVoiceOurShelves-DiskMonitor' `
  -Action $action `
  -Trigger $trigger `
  -Settings $settings `
  -Description 'Hourly check of yvos_private_uploads against 70 percent of DISK_BUDGET_MB' `
  -Force | Select-Object TaskName, State

schtasks /query /tn 'YourVoiceOurShelves-DiskMonitor' /v /fo list
