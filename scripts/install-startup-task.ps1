$ErrorActionPreference = 'Stop'
$principal = [Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'Run this script in an elevated PowerShell (Run as Administrator).'
}

$root = Split-Path -Parent $PSScriptRoot
$script = Join-Path $root 'scripts/start-stack.ps1'
$action = New-ScheduledTaskAction `
    -Execute 'conhost.exe' `
    -Argument ('--headless powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "{0}"' -f $script)
$trigger = New-ScheduledTaskTrigger -AtLogOn
$settings = New-ScheduledTaskSettingsSet `
    -Hidden `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1) `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 10)

Register-ScheduledTask `
    -TaskName 'YourVoiceOurShelves-Start' `
    -Action $action `
    -Trigger $trigger `
    -Settings $settings `
    -Description 'Start the Your Voice, Our Shelves Docker stack at logon (hidden, retries 3x)' `
    -Force | Select-Object TaskName, State

schtasks /query /tn 'YourVoiceOurShelves-Start' /v /fo list
