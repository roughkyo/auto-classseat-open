// 로컬판 배포 폴더/ZIP 생성: node scripts/package-local.mjs (보통 npm run package:local)
import { existsSync, mkdirSync, rmSync, cpSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import writeXlsxFile from 'write-excel-file/node'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const distDir = join(root, 'dist-local')
const launcherDir = join(root, 'launcher')
const releaseDir = join(root, 'release')
const pkgName = 'ClassSeat_로컬판'
const pkgDir = join(releaseDir, pkgName)
const zipPath = join(releaseDir, `${pkgName}.zip`)
const sysRoot = process.env.SystemRoot || 'C:\\Windows'
const tarExe = join(sysRoot, 'System32', 'tar.exe')
const psExe = join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')

function fail(msg) {
  console.error(`[package:local] 오류: ${msg}`)
  process.exit(1)
}

if (!existsSync(join(distDir, 'index.html'))) {
  fail('dist-local/index.html 이 없습니다. 먼저 `npm run build:local` 을 실행하세요 (또는 `npm run package:local`).')
}
for (const f of ['server.ps1', '자리배치_실행.bat', '사용법.txt']) {
  if (!existsSync(join(launcherDir, f))) fail(`launcher/${f} 가 없습니다.`)
}

// dist-local 이 로컬판 모드(localapp)로 빌드됐는지 확인: assets/*.js 에 /api/records-file 문자열이 있어야 한다.
{
  const assetsDir = join(distDir, 'assets')
  const jsFiles = existsSync(assetsDir) ? readdirSync(assetsDir).filter((f) => f.endsWith('.js')) : []
  const isLocal = jsFiles.some((f) => readFileSync(join(assetsDir, f), 'utf8').includes('/api/records-file'))
  if (!isLocal) fail('dist-local 이 로컬판 모드로 빌드되지 않았습니다(/api/records-file 없음). run npm run build:local')
}

// 1. 폴더 재생성 (release/ 안의 다른 파일은 건드리지 않고, 이번에 다시 만들 폴더와 ZIP 만 지운다)
rmSync(pkgDir, { recursive: true, force: true })
rmSync(zipPath, { force: true })
mkdirSync(releaseDir, { recursive: true })
mkdirSync(join(pkgDir, 'app', 'backup'), { recursive: true })

// 2. 파일 복사
cpSync(distDir, join(pkgDir, 'app', 'web'), { recursive: true })
cpSync(join(launcherDir, 'server.ps1'), join(pkgDir, 'app', 'server.ps1'))
writeFileSync(join(pkgDir, 'app', 'backup', '.keep'), '')
cpSync(join(launcherDir, '자리배치_실행.bat'), join(pkgDir, '자리배치_실행.bat'))
cpSync(join(launcherDir, '사용법.txt'), join(pkgDir, '사용법.txt'))

// 2-1. server.ps1 검증: BOM 이 정확히 하나여야 하고(이중 BOM 이면 PowerShell 이 구문 오류), 구문 검사를 통과해야 한다.
{
  const packedPs1 = join(pkgDir, 'app', 'server.ps1')
  const b = readFileSync(packedPs1)
  let bomCount = 0
  while (b[bomCount * 3] === 0xef && b[bomCount * 3 + 1] === 0xbb && b[bomCount * 3 + 2] === 0xbf) bomCount++
  if (bomCount !== 1) fail(`server.ps1 의 BOM 이 ${bomCount}개입니다(정확히 1개여야 함).`)
  const chk = spawnSync(
    psExe,
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      '$e=$null;[void][System.Management.Automation.Language.Parser]::ParseFile($env:PS1,[ref]$null,[ref]$e); if($e){$e|%{$_.ToString()}; exit 1}',
    ],
    { env: { ...process.env, PS1: packedPs1 }, encoding: 'utf8' },
  )
  if (chk.status !== 0) fail(`server.ps1 구문 검사 실패:\n${chk.stdout || ''}${chk.stderr || ''}${chk.error || ''}`)
}

// 3. 가상 예시 학생명렬.xlsx (실존 인물과 무관한 가상 데이터)
const header = ['번호', '학번', '이름', '성별', '특이사항', '비고']
const names = [
  ['가온', '여', ''], ['나래', '여', '시력'], ['다온', '남', ''], ['라온', '남', '키큼'], ['마루', '남', ''],
  ['바다', '여', ''], ['사랑', '여', '앞자리'], ['아라', '여', ''], ['자람', '남', ''], ['차미', '여', ''],
  ['카이', '남', '키큼'], ['타래', '남', ''], ['파랑', '남', '시력'], ['하늘', '여', ''], ['보람', '여', ''],
  ['새롬', '여', ''], ['소담', '여', '앞자리'], ['여울', '남', ''], ['이든', '남', ''], ['해솔', '남', ''],
]
const bold = { fontWeight: 'bold' }
const studentRows = [header.map((v) => ({ value: v, ...bold }))]
names.forEach(([name, gender, detail], i) => {
  const no = i + 1
  studentRows.push([
    { value: no, type: Number },
    { value: String(30100 + no), type: String },
    { value: name, type: String },
    { value: gender, type: String },
    detail ? { value: detail, type: String } : null,
    null,
  ])
})
const hiddenHeader = ['짝 금지', '짝 희망', '뒷줄 금지', '1~2줄', '맨 앞줄']
const hiddenRows = [
  hiddenHeader.map((v) => ({ value: v, ...bold })),
  [
    { value: '가온,다온', type: String },
    { value: '나래,바다', type: String },
    { value: '나래', type: String },
    { value: '파랑', type: String },
    { value: '사랑', type: String },
  ],
]
await writeXlsxFile(
  [
    { sheet: '학생명렬', data: studentRows },
    { sheet: 'hidden', data: hiddenRows },
  ],
).toFile(join(pkgDir, '학생명렬.xlsx'))

// 4. ZIP: Windows 내장 tar(bsdtar)는 UTF-8 이름·슬래시 구분자 ZIP을 만든다. 없으면 .NET ZipFile 로 대체.
//    경로는 인자/환경변수로 넘겨 한글·공백 문제를 피한다.
let zipped = false
const t = spawnSync(tarExe, ['-a', '-c', '-f', zipPath, '-C', releaseDir, pkgName], { encoding: 'utf8' })
if (t.status === 0 && existsSync(zipPath)) zipped = true
if (!zipped) {
  const psScript = [
    "$ErrorActionPreference='Stop'",
    'Add-Type -AssemblyName System.IO.Compression.FileSystem',
    'if (Test-Path -LiteralPath $env:CS_ZIP) { Remove-Item -LiteralPath $env:CS_ZIP -Force }',
    '[System.IO.Compression.ZipFile]::CreateFromDirectory($env:CS_SRC, $env:CS_ZIP, [System.IO.Compression.CompressionLevel]::Optimal, $true)',
  ].join('; ')
  const r = spawnSync(psExe, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', psScript], {
    env: { ...process.env, CS_SRC: pkgDir, CS_ZIP: zipPath },
    encoding: 'utf8',
  })
  if (r.status !== 0) fail(`ZIP 생성 실패: ${r.stderr || r.stdout || r.error}`)
}

// 5. ZIP 내용 검증: 항목 이름을 UTF-8 파일로 뽑아 필요한 파일이 한글 이름 그대로 들어 있는지 확인
{
  const listFile = join(tmpdir(), `classseat_ziplist_${process.pid}.txt`)
  const ps = [
    "$ErrorActionPreference='Stop'",
    'Add-Type -AssemblyName System.IO.Compression.FileSystem',
    '$z=[System.IO.Compression.ZipFile]::OpenRead($env:CS_ZIP)',
    'try { $n=$z.Entries | ForEach-Object { $_.FullName }; [System.IO.File]::WriteAllLines($env:CS_LIST, [string[]]$n, (New-Object System.Text.UTF8Encoding $false)) } finally { $z.Dispose() }',
  ].join('; ')
  const r = spawnSync(psExe, ['-NoProfile', '-NonInteractive', '-Command', ps], {
    env: { ...process.env, CS_ZIP: zipPath, CS_LIST: listFile },
    encoding: 'utf8',
  })
  if (r.status !== 0) fail(`ZIP 목록 확인 실패: ${r.stderr || r.stdout || r.error}`)
  const entries = readFileSync(listFile, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((e) => e.replace(/\\/g, '/'))
  rmSync(listFile, { force: true })
  const need = ['자리배치_실행.bat', 'app/server.ps1', '사용법.txt', '학생명렬.xlsx', 'app/web/index.html']
  const missing = need.filter((n) => !entries.includes(`${pkgName}/${n}`))
  if (missing.length) fail(`ZIP 에 필요한 파일이 없습니다: ${missing.join(', ')} (실제 항목 일부: ${entries.slice(0, 8).join(', ')})`)
  console.log(`[package:local] ZIP 검증 통과 (항목 ${entries.length}개)`)
}

const kb = (p) => `${(statSync(p).size / 1024).toFixed(1)} KB`
console.log('[package:local] 완료')
console.log(`  폴더: ${pkgDir}`)
console.log(`  ZIP : ${zipPath} (${kb(zipPath)})`)
console.log(`  학생명렬.xlsx: ${kb(join(pkgDir, '학생명렬.xlsx'))}, 예시 학생 ${names.length}명`)
