param(
  [string]$PublicBase = 'http://127.0.0.1:8090',
  [string]$MutateBase = 'http://127.0.0.1:1337',
  [string]$AdminBase = 'http://127.0.0.1:8091',
  [string]$HostName = $env:TAILNET_HOST,
  [string]$Identity = $env:MANAGER_EMAILS
)

$ErrorActionPreference = 'Stop'
if (-not $env:PORTAL_ORIGIN) {
  $envFile = Join-Path (Split-Path -Parent $PSScriptRoot) '.env'
  if (Test-Path -LiteralPath $envFile) {
    $portalLine = @(Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^PORTAL_ORIGIN=' } | Select-Object -Last 1)
    if ($portalLine.Count -gt 0) {
      $env:PORTAL_ORIGIN = ($portalLine[0] -replace '^PORTAL_ORIGIN=', '').Trim().Trim('"').Trim("'")
    }
  }
}
if (-not $HostName) {
  $HostName = 'localhost'
}
if (-not $Identity) {
  $Identity = 'manager@example.invalid'
}
$Identity = ($Identity -split ',')[0].Trim()

$script:failures = 0

function Invoke-Curl {
  param(
    [Parameter(Mandatory = $true)]
    [string[]]$CurlArgs,
    [string]$OutFile = 'NUL'
  )

  $allArgs = @('-sS', '-o', $OutFile, '-w', '%{http_code}') + $CurlArgs
  $previous = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  $code = & curl.exe @allArgs 2>$null
  $ErrorActionPreference = $previous
  if (-not $code) {
    $code = '000'
  }
  return ([string]$code).Trim()
}

function Invoke-Status {
  param(
    [string]$Uri,
    [string]$Method = 'GET',
    [hashtable]$Headers = @{},
    [string]$Body = ''
  )

  $curlArgs = @('-X', $Method)
  foreach ($key in $Headers.Keys) {
    $curlArgs += @('-H', "$key`: $($Headers[$key])")
  }
  if ($Body) {
    $curlArgs += @('--data', $Body)
  }
  $curlArgs += $Uri
  return Invoke-Curl -CurlArgs $curlArgs
}

function Invoke-Response {
  param(
    [string]$Uri,
    [string]$Method = 'GET',
    [hashtable]$Headers = @{},
    [string]$Body = '',
    [string]$BodyFile = '',
    [string[]]$Form = @()
  )

  $responseFile = [System.IO.Path]::GetTempFileName()
  try {
    $curlArgs = @('-X', $Method)
    foreach ($key in $Headers.Keys) {
      $curlArgs += @('-H', "$key`: $($Headers[$key])")
    }
    if ($Form.Count -gt 0) {
      $curlArgs += $Form
    } elseif ($BodyFile) {
      $curlArgs += @('--data-binary', "@$BodyFile")
    } elseif ($Body) {
      $curlArgs += @('--data', $Body)
    }
    $curlArgs += $Uri
    $code = Invoke-Curl -CurlArgs $curlArgs -OutFile $responseFile
    $bodyText = [System.IO.File]::ReadAllText($responseFile)
    return [pscustomobject]@{ Code = $code; Body = $bodyText }
  } finally {
    Remove-Item -LiteralPath $responseFile -Force -ErrorAction SilentlyContinue
  }
}

function Invoke-Binary {
  param(
    [string]$Uri,
    [hashtable]$Headers = @{},
    [Parameter(Mandatory = $true)]
    [string]$OutFile
  )

  $curlArgs = @('-X', 'GET')
  foreach ($key in $Headers.Keys) {
    $curlArgs += @('-H', "$key`: $($Headers[$key])")
  }
  $curlArgs += $Uri
  return Invoke-Curl -CurlArgs $curlArgs -OutFile $OutFile
}

function Invoke-Cors {
  param(
    [string]$Uri,
    [string]$Origin,
    [hashtable]$Headers = @{}
  )

  $headerFile = [System.IO.Path]::GetTempFileName()
  try {
    $curlArgs = @('-sS', '-D', $headerFile, '-o', 'NUL', '-X', 'OPTIONS')
    foreach ($key in $Headers.Keys) {
      $curlArgs += @('-H', "$key`: $($Headers[$key])")
    }
    $curlArgs += @(
      '-H', "Origin`: $Origin",
      '-H', 'Access-Control-Request-Method: POST',
      '-H', 'Access-Control-Request-Headers: content-type',
      $Uri
    )
    & curl.exe @curlArgs 2>$null | Out-Null
    $lines = @(Get-Content -LiteralPath $headerFile)
    $status = @($lines | Where-Object { $_ -match '^HTTP/' } | Select-Object -Last 1)
    $allow = @($lines | Where-Object { $_ -match '(?i)^access-control-allow-origin:' } | Select-Object -Last 1)
    return [pscustomobject]@{
      Status = if ($status.Count -gt 0) { $status[0].Trim() } else { '000' }
      Allow  = if ($allow.Count -gt 0) { ($allow[0] -replace '(?i)^access-control-allow-origin:\s*', '').Trim() } else { '' }
    }
  } finally {
    Remove-Item -LiteralPath $headerFile -Force -ErrorAction SilentlyContinue
  }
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

function Assert-True {
  param(
    [string]$Name,
    [bool]$Condition
  )

  if ($Condition) {
    Write-Host "PASS $Name"
    return
  }
  Write-Host "FAIL $Name"
  $script:failures++
}

function Read-Json {
  param([string]$Text)

  if ([string]::IsNullOrWhiteSpace($Text)) {
    return $null
  }
  try {
    return ($Text | ConvertFrom-Json)
  } catch {
    return $null
  }
}

$publicHost = @{ Host = $HostName }
$adminHeaders = @{ Host = $HostName; 'Tailscale-User-Login' = $Identity }

Assert-Code 'public healthz' (Invoke-Status "$PublicBase/healthz") @('200')
$categoriesResponse = Invoke-Response "$PublicBase/api/public/categories" -Headers $publicHost
Assert-Code 'public categories' $categoriesResponse.Code @('200')
Assert-Code 'public submissions preflight' (Invoke-Status "$PublicBase/api/public/submissions" -Method OPTIONS -Headers $publicHost) @('200', '204')
$portalOrigin = $env:PORTAL_ORIGIN
if ($portalOrigin) {
  $portalOrigin = $portalOrigin.TrimEnd('/')
  $corsAllowed = Invoke-Cors "$PublicBase/api/public/submissions" $portalOrigin $publicHost
  Assert-True "CORS allows portal origin -> $($corsAllowed.Allow)" ($corsAllowed.Allow -eq $portalOrigin)
  $corsDenied = Invoke-Cors "$PublicBase/api/public/submissions" 'https://evil.example' $publicHost
  Assert-True 'CORS denies other origin' ([string]::IsNullOrWhiteSpace($corsDenied.Allow))
}
Assert-Code 'strapi health' (Invoke-Status 'http://127.0.0.1:1337/_health') @('200', '204')
Assert-Code 'manager gateway route' (Invoke-Status "$AdminBase/api/manage/submissions" -Headers $adminHeaders) @('401', '403')

$categories = @(Read-Json $categoriesResponse.Body)
Assert-True 'categories body is non-empty JSON' ($categories.Count -gt 0)
$categoryId = ''
if ($categories.Count -gt 0) {
  $categoryId = [string]$categories[0].id
}
Assert-True 'category id extracted' ([bool]$categoryId)

$smokeToken = $env:SMOKE_TEST_TOKEN
$managerEmail = $env:SMOKE_MANAGER_EMAIL
$managerPassword = $env:SMOKE_MANAGER_PASSWORD

if (-not $smokeToken -or -not $managerEmail -or -not $managerPassword) {
  Write-Warning 'SMOKE_TEST_TOKEN, SMOKE_MANAGER_EMAIL or SMOKE_MANAGER_PASSWORD is missing; skipping submission/image mutation checks.'
} elseif (-not $categoryId) {
  Write-Warning 'No public category id was returned; skipping submission/image mutation checks.'
} else {
  $referencePattern = '^YVOS-[0-9]{4}-[0-9]{6}$'
  $contractPath = Join-Path $PSScriptRoot '..\contracts\submission-rules.json'
  if (Test-Path -LiteralPath $contractPath) {
    $contract = Read-Json ([System.IO.File]::ReadAllText($contractPath))
    if ($contract -and $contract.reference -and $contract.reference.pattern) {
      $referencePattern = $contract.reference.pattern
    }
  }

  $pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=='
  $marker = 'SMOKE-' + [guid]::NewGuid().ToString('N')
  $requestId = [guid]::NewGuid().ToString()
  $submittedAt = (Get-Date).ToUniversalTime().ToString('o')
  $storeLocation = 'Smoke test store'
  $adminIdentity = $managerEmail
  $tempFiles = @()
  $cleanupDocumentId = ''
  $cleanupImageId = ''
  $cleanupHeaders = $null

  try {
    $pngFile = [System.IO.Path]::GetTempFileName()
    $tempFiles += $pngFile
    [System.IO.File]::WriteAllBytes($pngFile, [Convert]::FromBase64String($pngBase64))

    $data = @{
      clientRequestId = $requestId
      type = 'missing_product'
      productName = $marker
      category = $categoryId
      formType = 'missing_product'
      submittedAt = $submittedAt
      storeLocation = $storeLocation
      fieldValues = @{
        productName = $marker
        category = $categoryId
        storeLocation = $storeLocation
      }
    }
    $dataFile = [System.IO.Path]::GetTempFileName()
    $tempFiles += $dataFile
    [System.IO.File]::WriteAllText($dataFile, ($data | ConvertTo-Json -Compress -Depth 6))

    $tokenFile = [System.IO.Path]::GetTempFileName()
    $tempFiles += $tokenFile
    [System.IO.File]::WriteAllText($tokenFile, $smokeToken)

    $submitForm = @(
      '-F', "data=<$dataFile",
      '-F', "turnstileToken=<$tokenFile",
      '-F', 'src=poster',
      '-F', "image=@$pngFile;type=image/png"
    )
    $submitResponse = Invoke-Response "$MutateBase/api/public/submissions" -Method POST -Headers $publicHost -Form $submitForm
    Assert-Code 'public submission' $submitResponse.Code @('201')
    $submission = Read-Json $submitResponse.Body
    $reference = [string]$submission.reference
    Assert-True 'submission reference format' ($reference -match $referencePattern)

    $login = @{
      identifier = $managerEmail
      password = $managerPassword
    }
    $loginFile = [System.IO.Path]::GetTempFileName()
    $tempFiles += $loginFile
    [System.IO.File]::WriteAllText($loginFile, ($login | ConvertTo-Json -Compress))

    $loginHeaders = $adminHeaders.Clone()
    $loginHeaders['Tailscale-User-Login'] = $adminIdentity
    $loginHeaders['Content-Type'] = 'application/json'
    $loginResponse = Invoke-Response "$AdminBase/api/auth/local" -Method POST -Headers $loginHeaders -BodyFile $loginFile
    Assert-Code 'manager login' $loginResponse.Code @('200')
    $loginJson = Read-Json $loginResponse.Body
    $jwt = [string]$loginJson.jwt
    Assert-True 'manager login jwt' ([bool]$jwt)
    if (-not $jwt) {
      throw 'Manager login did not return a JWT; skipping dependent checks.'
    }

    $manageHeaders = @{
      Host = $HostName
      'Tailscale-User-Login' = $adminIdentity
      Authorization = "Bearer $jwt"
    }
    $cleanupHeaders = $manageHeaders.Clone()
    $cleanupHeaders['Content-Type'] = 'application/json'

    $searchUri = "$AdminBase/api/manage/submissions?q=$([uri]::EscapeDataString($marker))"
    $searchResponse = Invoke-Response $searchUri -Headers $manageHeaders
    Assert-Code 'manage submissions search' $searchResponse.Code @('200')
    $searchJson = Read-Json $searchResponse.Body
    $row = @($searchJson.data) | Where-Object { $_ -and ([string]$_.productName) -like "*$marker*" } | Select-Object -First 1
    Assert-True 'manage search found smoke marker' ($null -ne $row)
    if (-not $row) {
      throw 'Manage search did not find the smoke submission; skipping dependent checks.'
    }
    $cleanupDocumentId = [string]$row.documentId

    $detailResponse = Invoke-Response "$AdminBase/api/manage/submissions/$cleanupDocumentId" -Headers $manageHeaders
    Assert-Code 'manage submission detail' $detailResponse.Code @('200')
    $detail = Read-Json $detailResponse.Body
    $images = @($detail.images)
    Assert-True 'detail has an image' ($images.Count -gt 0)
    $image = $images[0]
    Assert-True 'detail images[0] is webp' ($image.mimeType -eq 'image/webp')
    Assert-True 'detail images[0] sizeBytes positive' ([int]$image.sizeBytes -gt 0)
    if (-not $image -or -not $image.id) {
      throw 'Submission detail did not include an image id; skipping image download.'
    }
    $cleanupImageId = [string]$image.id

    $imageFile = [System.IO.Path]::GetTempFileName()
    $tempFiles += $imageFile
    $downloadCode = Invoke-Binary "$AdminBase/api/manage/images/$cleanupImageId/file" -Headers $manageHeaders -OutFile $imageFile
    Assert-Code 'manage image download' $downloadCode @('200')
    if ($downloadCode -ne '200') {
      throw 'Image download failed; skipping image checks.'
    }
    $bytes = [System.IO.File]::ReadAllBytes($imageFile)
    $hasMagic = ($bytes.Length -ge 12) -and
      ([System.Text.Encoding]::ASCII.GetString($bytes, 0, 4) -eq 'RIFF') -and
      ([System.Text.Encoding]::ASCII.GetString($bytes, 8, 4) -eq 'WEBP')
    Assert-True 'downloaded image has RIFF/WEBP magic' $hasMagic
    Assert-True 'downloaded image byte length is positive' ($bytes.Length -gt 0)
    Assert-True 'downloaded image byte length matches detail' ($bytes.Length -eq [int]$image.sizeBytes)
  } finally {
    try {
      if ($cleanupDocumentId -and $cleanupHeaders) {
        $spamResponse = Invoke-Response "$AdminBase/api/manage/submissions/$cleanupDocumentId/spam" -Method PATCH -Headers $cleanupHeaders -Body '{"isSpam":true}'
        Assert-Code 'smoke row marked spam' $spamResponse.Code @('200')
      }
      if ($cleanupImageId -and $cleanupHeaders) {
        $deleteResponse = Invoke-Response "$AdminBase/api/manage/images/$cleanupImageId" -Method DELETE -Headers $cleanupHeaders
        Assert-Code 'smoke image deleted' $deleteResponse.Code @('204')
      }
    } finally {
      foreach ($path in $tempFiles) {
        Remove-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue
      }
    }
  }
}

if ($script:failures -gt 0) {
  throw "$($script:failures) smoke test assertion(s) failed."
}
Write-Host 'Smoke test passed.'
