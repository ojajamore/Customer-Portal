param(
  [string]$PublicBase = 'http://127.0.0.1:8090',
  [string]$AdminBase = 'http://127.0.0.1:8091',
  [string]$HostName = $env:TAILNET_HOST,
  [string]$Identity = '',
  [string]$LanBase = '',
  [string]$LanHost = ''
)

$ErrorActionPreference = 'Stop'
if (-not $HostName) { throw 'Set TAILNET_HOST or pass -HostName.' }
if (-not $Identity -and $env:MANAGER_EMAILS) {
  $Identity = ($env:MANAGER_EMAILS -split ',')[0].Trim()
}
if (-not $Identity) { throw 'Set MANAGER_EMAILS or pass -Identity.' }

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
  if ($Body) { $curlArgs += @('--data', $Body) }
  $curlArgs += $Uri

  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  $code = & curl.exe @curlArgs 2>$null
  $ErrorActionPreference = $previous
  if (-not $code) { $code = '000' }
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

$publicHost = @{ Host = $HostName }
$adminHeaders = @{ Host = $HostName; 'Tailscale-User-Login' = $Identity }

Assert-Code 'public healthz' (Invoke-Status "$PublicBase/healthz") @('200')
Assert-Code 'public categories' (Invoke-Status "$PublicBase/api/public/categories" -Headers $publicHost) @('200')
Assert-Code 'public submissions preflight' (Invoke-Status "$PublicBase/api/public/submissions" -Method OPTIONS -Headers $publicHost) @('200', '204')
Assert-Code 'public submissions GET blocked' (Invoke-Status "$PublicBase/api/public/submissions" -Headers $publicHost) @('403')
Assert-Code 'public categories DELETE blocked' (Invoke-Status "$PublicBase/api/public/categories" -Method DELETE -Headers $publicHost) @('403')
Assert-Code 'public manage blocked' (Invoke-Status "$PublicBase/api/manage/submissions" -Headers $publicHost) @('404')
Assert-Code 'public admin blocked' (Invoke-Status "$PublicBase/admin" -Headers $publicHost) @('404')
Assert-Code 'public unknown host' (Invoke-Status "$PublicBase/api/public/categories" -Headers @{ Host = 'unknown.invalid' }) @('000', '444')

$loginBody = '{"identifier":"none@example.invalid","password":"invalid"}'
$loginHeaders = $adminHeaders.Clone()
$loginHeaders['Content-Type'] = 'application/json'
Assert-Code 'admin login route' (Invoke-Status "$AdminBase/api/auth/local" -Method POST -Headers $loginHeaders -Body $loginBody) @('400', '401')
Assert-Code 'admin me route' (Invoke-Status "$AdminBase/api/users/me" -Headers $adminHeaders) @('401', '403')
Assert-Code 'admin manage route' (Invoke-Status "$AdminBase/api/manage/submissions" -Headers $adminHeaders) @('403')
Assert-Code 'admin submission delete missing token' (Invoke-Status "$AdminBase/api/manage/submissions/doc-1" -Method DELETE -Headers $adminHeaders) @('403')
Assert-Code 'admin register blocked' (Invoke-Status "$AdminBase/api/auth/register" -Method POST -Headers $adminHeaders) @('404')
Assert-Code 'admin forgot-password blocked' (Invoke-Status "$AdminBase/api/auth/forgot-password" -Method POST -Headers $adminHeaders) @('404')
Assert-Code 'admin upload blocked' (Invoke-Status "$AdminBase/api/upload" -Method POST -Headers $adminHeaders) @('404')
Assert-Code 'admin unknown api blocked' (Invoke-Status "$AdminBase/api/not-a-route" -Headers $adminHeaders) @('404')
Assert-Code 'admin index' (Invoke-Status "$AdminBase/" -Headers $adminHeaders) @('200')
Assert-Code 'admin missing identity' (Invoke-Status "$AdminBase/api/manage/submissions" -Headers @{ Host = $HostName }) @('403')

if ($LanBase) {
  if (-not $LanHost) { throw 'Pass -LanHost with -LanBase.' }
  $lanHeaders = @{ Host = $LanHost }
  $lanLoginHeaders = $lanHeaders.Clone()
  $lanLoginHeaders['Content-Type'] = 'application/json'
  Assert-Code 'lan admin index' (Invoke-Status "$LanBase/" -Headers $lanHeaders) @('200')
  Assert-Code 'lan login route' (Invoke-Status "$LanBase/api/auth/local" -Method POST -Headers $lanLoginHeaders -Body $loginBody) @('400', '401')
  Assert-Code 'lan manage missing token' (Invoke-Status "$LanBase/api/manage/submissions" -Headers $lanHeaders) @('403')
  Assert-Code 'lan unknown host' (Invoke-Status "$LanBase/" -Headers @{ Host = 'unknown.invalid' }) @('000', '403')
}

if ($script:failures -gt 0) {
  throw "$($script:failures) gateway matrix assertion(s) failed."
}
Write-Host 'Gateway matrix passed.'
