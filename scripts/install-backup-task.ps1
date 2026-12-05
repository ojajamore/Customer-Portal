$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$script = Join-Path $root 'scripts/backup.ps1'
$installer = Join-Path $root 'scripts/install-backup-task.ps1'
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
$trigger = New-ScheduledTaskTrigger -Daily -At 02:00
$settings = New-ScheduledTaskSettingsSet `
  -Hidden `
  -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries `
  -RestartCount 3 `
  -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit (New-TimeSpan -Minutes 30)

Register-ScheduledTask `
  -TaskName 'YourVoiceOurShelves-Backup' `
  -Action $action `
  -Trigger $trigger `
  -Settings $settings `
  -Description 'Nightly backup at 02:00 (local dump, uploads archive, encrypted offsite copy when configured)' `
  -Force | Select-Object TaskName, State

schtasks /query /tn 'YourVoiceOurShelves-Backup' /v /fo list
