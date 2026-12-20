# ClassSeat local server (PowerShell 5.1 compatible). Save as UTF-8 with a SINGLE BOM.
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Net.Http -ErrorAction SilentlyContinue
Add-Type -AssemblyName System.IO.Compression

$VERSION      = '3.2-local'
$STUDENT_NAME = '학생명렬.xlsx'
$RECORDS_NAME = '자리배치_기록.xlsx'
$MAX_BYTES    = 20MB
$MAX_UNZIPPED = 200MB
$KEEP_BACKUPS = 20
$COOKIE_NAME  = 'classseat_session'
$XLSX_MIME    = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
$LOCKED_MSG   = '자리배치_기록.xlsx가 엑셀에서 열려 있어요. 엑셀을 닫고 다시 저장해 주세요.'
$TOO_BIG_MSG  = '엑셀 파일이 너무 커요(20MB 초과).'
$CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; media-src 'self' https://actions.google.com; frame-ancestors 'none'; base-uri 'self'; form-action 'none'; object-src 'none'"

$scriptDir = $PSScriptRoot
if (-not $scriptDir) { $scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path }
$baseDir   = [System.IO.Path]::GetFullPath((Join-Path $scriptDir '..'))
$webRoot   = [System.IO.Path]::GetFullPath((Join-Path $scriptDir 'web'))
$backupDir = Join-Path $scriptDir 'backup'
$sessionPath = Join-Path $scriptDir '.session.json'
$recordsPath = Join-Path $baseDir $RECORDS_NAME

$mime = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.mjs' = 'text/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'; '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'
  '.jpeg' = 'image/jpeg'; '.ico' = 'image/x-icon'; '.json' = 'application/json; charset=utf-8'
  '.woff2' = 'font/woff2'; '.mp3' = 'audio/mpeg'; '.wav' = 'audio/wav'; '.map' = 'application/json; charset=utf-8'
  '.txt' = 'text/plain; charset=utf-8'; '.webmanifest' = 'application/manifest+json'
}

$script:lastStatus = 0
$script:lastCode = ''

if (-not (Test-Path -LiteralPath (Join-Path $webRoot 'index.html'))) {
  Write-Host '[오류] app\web 폴더(또는 index.html)를 찾을 수 없습니다. 폴더를 통째로 다시 풀어 주세요.'
  Write-Host ('  확인한 위치: ' + $webRoot)
  exit 1
}

# ---------- helpers ----------
function Open-Browser([string]$u) {
  try { Start-Process $u } catch { Write-Host '브라우저가 자동으로 열리지 않았습니다. 위 주소를 브라우저에 직접 입력해 주세요.' }
}

function Send-Bytes($ctx, [int]$status, [string]$contentType, [byte[]]$bytes, [bool]$noStore) {
  $res = $ctx.Response
  $res.StatusCode = $status
  $res.ContentType = $contentType
  if ($noStore) { $res.Headers['Cache-Control'] = 'no-store' }
  $res.Headers['X-Content-Type-Options'] = 'nosniff'
  $res.Headers['X-Frame-Options'] = 'DENY'
  $res.Headers['Referrer-Policy'] = 'no-referrer'
  $res.Headers['Cross-Origin-Resource-Policy'] = 'same-origin'
  if ($contentType.StartsWith('text/html')) { $res.Headers['Content-Security-Policy'] = $CSP }
  $script:lastStatus = $status
  if (-not $script:lastCode) { $script:lastCode = 'HTTP' }
  $res.ContentLength64 = $bytes.Length
  if ($bytes.Length -gt 0 -and $ctx.Request.HttpMethod -ne 'HEAD') { $res.OutputStream.Write($bytes, 0, $bytes.Length) }
}

function Send-Text($ctx, [int]$status, [string]$code, [string]$text) {
  $script:lastCode = $code
  Send-Bytes $ctx $status 'text/plain; charset=utf-8' ([Text.Encoding]::UTF8.GetBytes($text)) $false
}

function Send-Json($ctx, [int]$status, $obj) {
  $json = ConvertTo-Json -InputObject $obj -Depth 6 -Compress
  $bytes = (New-Object System.Text.UTF8Encoding $false).GetBytes($json)
  Send-Bytes $ctx $status 'application/json; charset=utf-8' $bytes $true
}

function Send-Ok($ctx, $data) { Send-Json $ctx 200 @{ ok = $true; data = $data } }

function Send-Err($ctx, [int]$status, [string]$code, [string]$message) {
  $script:lastCode = $code
  Send-Json $ctx $status @{ ok = $false; error = @{ code = $code; message = $message } }
}

function Read-SharedFile([string]$path) {
  $fs = New-Object System.IO.FileStream($path, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
  try {
    $ms = New-Object System.IO.MemoryStream
    $fs.CopyTo($ms)
    return ,$ms.ToArray()
  } finally { $fs.Dispose() }
}

function Get-FileSize([string]$path) {
  return (New-Object System.IO.FileInfo($path)).Length
}

# Student file: ONLY the exact name next to the .bat file (no fallback to other .xlsx files).
function Find-StudentFile {
  $preferred = Join-Path $baseDir $STUDENT_NAME
  if (Test-Path -LiteralPath $preferred -PathType Leaf) { return $preferred }
  return $null
}

function Get-OtherXlsxNames {
  $names = @(Get-ChildItem -LiteralPath $baseDir -Filter '*.xlsx' -File -ErrorAction SilentlyContinue |
    Where-Object { -not $_.Name.StartsWith('~$') -and $_.Name -ne $RECORDS_NAME -and $_.Extension -ieq '.xlsx' } |
    Sort-Object Name | ForEach-Object { $_.Name })
  return ,$names
}

function Test-SharingViolation($ex) {
  while ($ex -ne $null) {
    if ($ex -is [System.IO.IOException]) {
      $code = $ex.HResult -band 0xFFFF
      if ($code -eq 32 -or $code -eq 33) { return $true }
    }
    $ex = $ex.InnerException
  }
  return $false
}

function Read-Body($req, [int]$limit) {
  $ms = New-Object System.IO.MemoryStream
  $buf = New-Object byte[] 81920
  $in = $req.InputStream
  while ($true) {
    $n = $in.Read($buf, 0, $buf.Length)
    if ($n -le 0) { break }
    $ms.Write($buf, 0, $n)
    if ($ms.Length -gt $limit) { return $null }
  }
  return ,$ms.ToArray()
}

# Returns $null when the bytes look like a real xlsx workbook, otherwise a short reason string.
function Test-Workbook([byte[]]$bytes) {
  if ($bytes.Length -lt 4 -or $bytes[0] -ne 0x50 -or $bytes[1] -ne 0x4B -or $bytes[2] -ne 0x03 -or $bytes[3] -ne 0x04) { return 'NOT_ZIP' }
  $ms = $null; $zip = $null
  $hasCt = $false; $hasWb = $false; [long]$total = 0
  try {
    $ms = New-Object System.IO.MemoryStream -ArgumentList (, $bytes)
    $zip = New-Object System.IO.Compression.ZipArchive($ms, [System.IO.Compression.ZipArchiveMode]::Read)
    foreach ($e in $zip.Entries) {
      $total += $e.Length
      if ($e.FullName -ieq '[Content_Types].xml') { $hasCt = $true }
      if ($e.FullName -ieq 'xl/workbook.xml') { $hasWb = $true }
    }
  } catch {
    return 'INVALID_ZIP'
  } finally {
    if ($zip) { $zip.Dispose() }
    if ($ms) { $ms.Dispose() }
  }
  if ($total -gt $MAX_UNZIPPED) { return 'TOO_BIG_UNZIPPED' }
  if (-not ($hasCt -and $hasWb)) { return 'NOT_WORKBOOK' }
  return $null
}

function Save-Records([byte[]]$bytes) {
  $tmp = Join-Path $baseDir '~tmp_자리배치_기록.tmp'
  try {
    if (Test-Path -LiteralPath $recordsPath -PathType Leaf) {
      # lock probe: fails with sharing violation when Excel has the file open
      $probe = New-Object System.IO.FileStream($recordsPath, [System.IO.FileMode]::Open, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
      $probe.Dispose()
      # backup (only when the existing file is a valid workbook of sane size)
      $doBackup = $true
      if ((Get-FileSize $recordsPath) -gt $MAX_BYTES) {
        $doBackup = $false
        Write-Host ('[경고] 기존 ' + $RECORDS_NAME + ' 이(가) 너무 커서 백업하지 않았습니다.')
      }
      $oldBytes = $null
      if ($doBackup) {
        $oldBytes = Read-SharedFile $recordsPath
        $why = Test-Workbook $oldBytes
        if ($why) {
          $doBackup = $false
          Write-Host ('[경고] 기존 ' + $RECORDS_NAME + ' 이(가) 올바른 엑셀 파일이 아니라서(' + $why + ') 백업하지 않았습니다.')
        }
      }
      if ($doBackup) {
        if (-not (Test-Path -LiteralPath $backupDir)) { New-Item -ItemType Directory -Path $backupDir | Out-Null }
        $stamp = (Get-Date).ToString('yyyyMMdd_HHmmss')
        $bak = Join-Path $backupDir ('자리배치_기록_' + $stamp + '.xlsx')
        $n = 2
        while (Test-Path -LiteralPath $bak) { $bak = Join-Path $backupDir ('자리배치_기록_' + $stamp + '_' + $n + '.xlsx'); $n++ }
        [System.IO.File]::WriteAllBytes($bak, $oldBytes)
        try {
          $old = Get-ChildItem -LiteralPath $backupDir -Filter '자리배치_기록_*.xlsx' -File |
            Sort-Object Name -Descending | Select-Object -Skip $KEEP_BACKUPS
          foreach ($f in $old) {
            try { Remove-Item -LiteralPath $f.FullName -Force -ErrorAction Stop }
            catch { Write-Host ('[경고] 오래된 백업을 지우지 못했습니다: ' + $f.Name + ' (' + $_.Exception.Message + ')') }
          }
        } catch {
          Write-Host ('[경고] 백업 정리 중 오류: ' + $_.Exception.Message)
        }
      }
    }
    [System.IO.File]::WriteAllBytes($tmp, $bytes)
    if (Test-Path -LiteralPath $recordsPath -PathType Leaf) {
      [System.IO.File]::Replace($tmp, $recordsPath, [NullString]::Value)
    } else {
      [System.IO.File]::Move($tmp, $recordsPath)
    }
  } finally {
    if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
  }
}

function Send-Static($ctx, [string]$urlPath) {
  $rel = $urlPath.TrimStart('/').Replace('/', '\')
  if ($rel -eq '') { $rel = 'index.html' }
  if ($rel.Contains(':') -or $rel.Contains([string][char]0)) { Send-Text $ctx 403 'FORBIDDEN' '403'; return }
  try { $full = [System.IO.Path]::GetFullPath((Join-Path $webRoot $rel)) }
  catch { Send-Text $ctx 403 'FORBIDDEN' '403'; return }
  $prefix = $webRoot.TrimEnd('\') + '\'
  if (-not $full.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) {
    Send-Text $ctx 403 'FORBIDDEN' '403'; return
  }
  if (-not (Test-Path -LiteralPath $full -PathType Leaf)) {
    Send-Text $ctx 404 'NOT_FOUND' '404'; return
  }
  $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
  $ct = $mime[$ext]
  if (-not $ct) { $ct = 'application/octet-stream' }
  $bytes = Read-SharedFile $full
  Send-Bytes $ctx 200 $ct $bytes $false
}

# constant-time string comparison
function Test-TokenEqual([string]$a, [string]$b) {
  if ($null -eq $a -or $null -eq $b) { return $false }
  $x = [Text.Encoding]::UTF8.GetBytes($a)
  $y = [Text.Encoding]::UTF8.GetBytes($b)
  $diff = $x.Length -bxor $y.Length
  $len = [Math]::Min($x.Length, $y.Length)
  for ($i = 0; $i -lt $len; $i++) { $diff = $diff -bor ($x[$i] -bxor $y[$i]) }
  return ($diff -eq 0)
}

function Get-CookieValue($req, [string]$name) {
  $h = $req.Headers['Cookie']
  if (-not $h) { return $null }
  foreach ($part in $h.Split(';')) {
    $kv = $part.Trim()
    if ($kv.StartsWith($name + '=')) { return $kv.Substring($name.Length + 1) }
  }
  return $null
}

# ---------- single instance: reuse a running server ----------
if (Test-Path -LiteralPath $sessionPath -PathType Leaf) {
  $prev = $null
  try { $prev = [System.IO.File]::ReadAllText($sessionPath, [Text.Encoding]::UTF8) | ConvertFrom-Json } catch {}
  if ($prev -and $prev.port -and $prev.token) {
    $alive = $false
    try {
      $r = [System.Net.HttpWebRequest]::Create("http://localhost:$($prev.port)/api/status")
      $r.Proxy = $null
      $r.Timeout = 1500
      $r.ReadWriteTimeout = 1500
      $r.Headers.Add('Cookie', "$COOKIE_NAME=$($prev.token)")
      $resp = $r.GetResponse()
      try { if ([int]$resp.StatusCode -eq 200) { $alive = $true } } finally { $resp.Close() }
    } catch {}
    if ($alive) {
      Write-Host '이미 실행 중입니다. 브라우저를 다시 엽니다.'
      Open-Browser ("http://localhost:$($prev.port)/?t=$($prev.token)")
      exit 0
    }
  }
}

# ---------- session token ----------
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
$tokBytes = New-Object byte[] 16
$rng.GetBytes($tokBytes)
$rng.Dispose()
$token = (($tokBytes | ForEach-Object { $_.ToString('x2') }) -join '')

# ---------- start listener ----------
$listener = $null
$port = 0
foreach ($p in 47815..47835) {
  $l = New-Object System.Net.HttpListener
  $l.Prefixes.Add("http://localhost:$p/")
  try { $l.Start(); $listener = $l; $port = $p; break }
  catch {
    Write-Host ('[안내] 포트 ' + $p + ' 사용 불가: ' + $_.Exception.Message)
    try { $l.Close() } catch {}
  }
}
if (-not $listener) {
  Write-Host '[오류] 사용할 수 있는 포트(47815~47835)가 없습니다. 이미 실행 중인 자리배치 창이 있는지 확인하고, 모두 닫은 뒤 다시 실행해 주세요.'
  exit 1
}
try {
  $listener.TimeoutManager.IdleConnection = [TimeSpan]::FromSeconds(60)
  $listener.TimeoutManager.EntityBody = [TimeSpan]::FromSeconds(30)
  $listener.TimeoutManager.HeaderWait = [TimeSpan]::FromSeconds(30)
} catch {}

$exitCode = 0
try {
  try {
    $sess = ConvertTo-Json -InputObject ([ordered]@{ port = $port; token = $token; pid = $PID }) -Compress
    [System.IO.File]::WriteAllText($sessionPath, $sess, (New-Object System.Text.UTF8Encoding $false))
  } catch {
    Write-Host ('[경고] 세션 파일을 쓰지 못했습니다(중복 실행 감지가 동작하지 않을 수 있어요): ' + $_.Exception.Message)
  }

  $openUrl = "http://localhost:$port/?t=$token"
  $sf = Find-StudentFile
  Write-Host '================================================'
  Write-Host ' 자리배치 프로그램이 실행 중입니다'
  Write-Host ('  주소: ' + $openUrl)
  if ($sf) { Write-Host ('  학생 명렬 파일: ' + (Split-Path -Leaf $sf)) }
  else {
    Write-Host ('  [주의] ' + $STUDENT_NAME + ' 파일이 없습니다. 이 폴더에 정확히 이 이름으로 넣어 주세요.')
    $seen = Get-OtherXlsxNames
    if ($seen.Count -gt 0) {
      Write-Host ('  이 폴더에서 보이는 엑셀 파일: ' + ($seen -join ', '))
      Write-Host ('  → 명단 파일의 이름을 ' + $STUDENT_NAME + ' 으로 바꿔 주세요. (다른 이름의 파일은 읽지 않습니다)')
    }
  }
  Write-Host ' 이 창을 닫으면 프로그램이 종료됩니다.'
  Write-Host '================================================'
  Open-Browser $openUrl

  $allowedHosts = @("localhost:$port", "127.0.0.1:$port")
  $allowedOrigins = @("http://localhost:$port", "http://127.0.0.1:$port")
  $unauthorizedMsg = '자리배치_실행.bat를 다시 실행해 주세요.'
  $failStreak = 0

  # ---------- main loop ----------
  while ($listener.IsListening) {
    $ctx = $null
    try {
      $ctx = $listener.GetContext()
      $failStreak = 0
    } catch {
      if (-not $listener.IsListening) { break }
      $failStreak++
      Write-Host ('[경고] 요청 수신 오류(' + $failStreak + '회 연속): ' + $_.Exception.Message)
      if ($failStreak -ge 20) {
        Write-Host '[오류] 요청을 받는 데 계속 실패해서 프로그램을 종료합니다. 자리배치_실행.bat를 다시 실행해 주세요.'
        $exitCode = 1
        break
      }
      Start-Sleep -Milliseconds 200
      continue
    }
    $req = $null
    $method = '?'
    $path = '?'
    $script:lastStatus = 0
    $script:lastCode = ''
    try {
      $req = $ctx.Request
      $method = $req.HttpMethod.ToUpperInvariant()
      $path = $req.Url.LocalPath

      # loopback only
      if (-not [System.Net.IPAddress]::IsLoopback($req.RemoteEndPoint.Address)) {
        Send-Text $ctx 403 'NOT_LOOPBACK' '403 Forbidden'
        continue
      }
      $hostHeader = $req.Headers['Host']
      if (-not $hostHeader -or ($allowedHosts -notcontains $hostHeader.ToLowerInvariant())) {
        Send-Text $ctx 403 'BAD_HOST' '403 Forbidden'
        continue
      }

      if ($path.StartsWith('/api/')) {
        $cookieVal = Get-CookieValue $req $COOKIE_NAME
        if (-not (Test-TokenEqual $cookieVal $token)) {
          Send-Err $ctx 401 'UNAUTHORIZED' $unauthorizedMsg
          continue
        }
        switch ($path) {
          '/api/status' {
            if ($method -ne 'GET') { Send-Err $ctx 405 'METHOD_NOT_ALLOWED' '허용되지 않는 요청입니다.'; break }
            $sf = Find-StudentFile
            $sfName = $null
            if ($sf) { $sfName = Split-Path -Leaf $sf }
            Send-Ok $ctx ([ordered]@{
              version = $VERSION; studentFile = $sfName; recordsFile = $RECORDS_NAME
              recordsExists = [bool](Test-Path -LiteralPath $recordsPath -PathType Leaf)
            })
          }
          '/api/students-file' {
            if ($method -ne 'GET') { Send-Err $ctx 405 'METHOD_NOT_ALLOWED' '허용되지 않는 요청입니다.'; break }
            $sf = Find-StudentFile
            if (-not $sf) { Send-Err $ctx 404 'NO_EXCEL' '학생명렬.xlsx 파일을 찾을 수 없어요. 자리배치_실행.bat와 같은 폴더에 넣어 주세요.'; break }
            if ((Get-FileSize $sf) -gt $MAX_BYTES) { Send-Err $ctx 413 'FILE_TOO_LARGE' $TOO_BIG_MSG; break }
            Send-Bytes $ctx 200 $XLSX_MIME (Read-SharedFile $sf) $true
          }
          '/api/records-file' {
            if ($method -eq 'GET') {
              if (-not (Test-Path -LiteralPath $recordsPath -PathType Leaf)) { Send-Err $ctx 404 'NOT_FOUND' '저장된 배치 기록이 아직 없어요.'; break }
              if ((Get-FileSize $recordsPath) -gt $MAX_BYTES) { Send-Err $ctx 413 'FILE_TOO_LARGE' $TOO_BIG_MSG; break }
              Send-Bytes $ctx 200 $XLSX_MIME (Read-SharedFile $recordsPath) $true
            } elseif ($method -eq 'PUT') {
              $origin = $req.Headers['Origin']
              $sfs = $req.Headers['Sec-Fetch-Site']
              if (($origin -and ($allowedOrigins -notcontains $origin.ToLowerInvariant())) -or $sfs -eq 'cross-site' -or $sfs -eq 'same-site') {
                Send-Err $ctx 403 'FORBIDDEN' '허용되지 않는 요청입니다.'; break
              }
              if ($req.ContentLength64 -gt $MAX_BYTES) { Send-Err $ctx 400 'BAD_REQUEST' '파일이 너무 커요(20MB 초과).'; break }
              $body = Read-Body $req $MAX_BYTES
              if ($null -eq $body) { Send-Err $ctx 400 'BAD_REQUEST' '파일이 너무 커요(20MB 초과).'; break }
              if ($body.Length -eq 0) { Send-Err $ctx 400 'BAD_REQUEST' '저장할 내용이 비어 있어요.'; break }
              $why = Test-Workbook $body
              if ($why) {
                Write-Host ('[안내] 저장 거부: 엑셀 형식 검사 실패(' + $why + ')')
                Send-Err $ctx 400 'BAD_REQUEST' '엑셀(xlsx) 파일 형식이 아니에요.'; break
              }
              try {
                Save-Records $body
              } catch {
                if (Test-SharingViolation $_.Exception) {
                  Send-Err $ctx 423 'FILE_LOCKED' $LOCKED_MSG; break
                }
                throw
              }
              Send-Ok $ctx @{ savedAt = (Get-Date).ToString('yyyy-MM-ddTHH:mm:ss') }
            } else {
              Send-Err $ctx 405 'METHOD_NOT_ALLOWED' '허용되지 않는 요청입니다.'
            }
          }
          default { Send-Err $ctx 404 'NOT_FOUND' '알 수 없는 요청입니다.' }
        }
      } elseif ($method -eq 'GET' -or $method -eq 'HEAD') {
        if ($method -eq 'GET' -and (Test-TokenEqual $req.QueryString['t'] $token)) {
          $ctx.Response.AppendHeader('Set-Cookie', ($COOKIE_NAME + '=' + $token + '; Path=/; HttpOnly; SameSite=Strict'))
        }
        Send-Static $ctx $path
      } else {
        Send-Text $ctx 405 'METHOD_NOT_ALLOWED' '405'
      }
    } catch {
      Write-Host ('[오류] ' + $method + ' ' + $path + ' -> ' + $_.Exception.Message)
      if (Test-SharingViolation $_.Exception) {
        try { Send-Err $ctx 423 'FILE_LOCKED' '엑셀 파일이 다른 프로그램에서 사용 중이에요. 엑셀을 닫고 다시 시도해 주세요.' } catch {}
      } else {
        try { Send-Err $ctx 500 'INTERNAL' '프로그램 안에서 오류가 났어요. 검은 창을 닫고 다시 실행해 주세요.' } catch {}
      }
    } finally {
      try {
        if ($script:lastStatus -lt 200 -or $script:lastStatus -ge 300) {
          $shownPath = $path
          if ($shownPath.Length -gt 200) { $shownPath = $shownPath.Substring(0, 200) }
          Write-Host ((Get-Date).ToString('HH:mm:ss') + ' ' + $method + ' ' + $shownPath + ' -> ' + $script:lastStatus + ' ' + $script:lastCode)
        }
      } catch {}
      try { $ctx.Response.Close() } catch {}
    }
  }
} finally {
  try { $listener.Close() } catch {}
  try {
    if (Test-Path -LiteralPath $sessionPath -PathType Leaf) {
      $cur = [System.IO.File]::ReadAllText($sessionPath, [Text.Encoding]::UTF8) | ConvertFrom-Json
      if ($cur.pid -eq $PID) { Remove-Item -LiteralPath $sessionPath -Force }
    }
  } catch {}
}
exit $exitCode
