param(
  [string]$PublicBase = 'http://127.0.0.1:8090',
  [string]$AdminBase = 'http://127.0.0.1:8091',
  [string]$HostName = $env:TAILNET_HOST,
  [string]$Identity = $env:MANAGER_EMAILS
)

$ErrorActionPreference = 'Stop'
if (-not $HostName) {
  $HostName = 'localhost'
}
if (-not $Identity) {
  $Identity = 'manager@example.invalid'
}
$Identity = ($Identity -split ',')[0].Trim()

$script:failures = 0

function Invoke-Status {
  param(
    [string]$Uri,
    [string]$Method = 'GET',
    [hashtable]$Headers = @{},
    [string]$Body = ''
  )

  $curlArgs = @('-sS', '-o', 'NUL', '-w', '%{http_code}', '-X', $Method)
  foreach ($key in $Headers.Keys) {
    $curlArgs += @('-H', "$key`: $($Headers[$key])")
  }
  if ($Body) {
    $curlArgs += @('--data', $Body)
  }
  $curlArgs += $Uri

  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  $code = & curl.exe @curlArgs 2>$null
  $ErrorActionPreference = $previous
  if (-not $code) {
    $code = '000'
  }
  return ([string]$code).Trim()
}

function Assert-Code {
  param(
    [string]$Name,
    [string]$Actual,
    [string[]]$Expected
  )

  if ($Expected -contains $Actual) {
    Write-Host "PASS $Name -> $Actual"
    return
  }
  Write-Host "FAIL $Name -> $Actual (expected $($Expected -join '/'))"
  $script:failures++
}

Assert-Code 'public healthz' (Invoke-Status "$PublicBase/healthz") @('200')
Assert-Code 'public categories' (Invoke-Status "$PublicBase/api/public/categories" -Headers @{ Host = $HostName }) @('200')
Assert-Code 'public submissions preflight' (Invoke-Status "$PublicBase/api/public/submissions" -Method OPTIONS -Headers @{ Host = $HostName }) @('200', '204')
Assert-Code 'strapi health' (Invoke-Status 'http://127.0.0.1:1337/_health') @('200', '204')
Assert-Code 'manager gateway route' (Invoke-Status "$AdminBase/api/manage/submissions" -Headers @{ Host = $HostName; 'Tailscale-User-Login' = $Identity }) @('401', '403')

if ($script:failures -gt 0) {
  throw "$($script:failures) smoke test assertion(s) failed."
}
Write-Host 'Smoke test passed.'
