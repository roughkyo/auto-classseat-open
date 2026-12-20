# TRD: ClassSeat Manager v3.1 기술 요구사항

- 작성일: 2026-12-20
- 상위 문서: [01_PRD](01_PRD.md)

## 1. 시스템 구성

```
[교사 브라우저]  React 19 SPA (Firebase Hosting, 정적 파일)
      │  HTTPS POST (Content-Type: text/plain, JSON 본문, token 포함)
      ▼
[교사 본인 계정의 Apps Script 웹앱]  (시트에 묶인 container-bound 스크립트)
      │  SpreadsheetApp.getActiveSpreadsheet()
      ▼
[교사 본인 통합 스프레드시트]  학생 명렬 / hidden / N월달 배치결과 (…)
```

- 제작자 서버는 없다. 정적 호스팅만 한다. 학생 데이터는 교사의 구글 드라이브와 교사 브라우저(localStorage)에만 있다.
- 웹은 교사가 설정창에 입력한 **웹앱 URL + API 토큰**으로만 통신한다. 빌드 환경변수로 기본 주소를 넣지 않는다.

## 2. 기술 스택

| 구분 | 사용 기술 | 변경 사항 |
|---|---|---|
| UI | React 19, Tailwind 3, framer-motion, lucide-react | 유지 |
| 상태 | zustand 5 + persist | 키 `class-seat-storage-v5`, `version`·`migrate` 추가 |
| 라우팅 | react-router-dom 7 (HashRouter) | 취약점 패치 버전으로 올림(`npm audit fix`) |
| 드래그 | @dnd-kit | 유지 |
| 캡처 | html2canvas | 유지 |
| 테스트 | **Vitest**(신규) | `npm test` = `vitest run` |
| 백엔드 | Google Apps Script(V8) | 전면 재작성(토큰, POST 단일 진입점) |
| 호스팅 | Firebase Hosting | 보안 헤더 추가 |

## 3. API 계약(웹 ↔ GAS)

### 3.1 전송 방식
- 모든 데이터 요청은 `POST {apiUrl}`로 보내고, 본문은 `JSON.stringify(request)`다.
- `Content-Type` 헤더를 지정하지 않는다(기본값 `text/plain;charset=UTF-8`). 단순 요청이라 CORS 사전 요청이 생기지 않는다. GAS는 `script.googleusercontent.com`으로 302 리다이렉트하고, 그쪽이 `Access-Control-Allow-Origin: *`로 응답하므로 브라우저가 응답 본문을 읽을 수 있다.
- `mode: 'no-cors'`는 쓰지 않는다(응답을 읽어야 하므로).
- 타임아웃은 20초(AbortController)다.
- `GET {apiUrl}`은 상태 확인용으로 `{"ok":true,"service":"classseat","version":"3.1"}`만 돌려주고, 데이터는 내보내지 않는다.

### 3.2 요청 형식
```json
{ "action": "getAllData", "token": "<API 토큰>", "payload": { } }
```

### 3.3 응답 형식
```json
{ "ok": true,  "data": { ... } }
{ "ok": false, "error": { "code": "INVALID_TOKEN", "message": "API 토큰이 올바르지 않습니다." } }
```

### 3.4 액션 목록
| action | payload | data |
|---|---|---|
| `ping` | 없음 | `{ version: "3.1", studentCount: number, sheetName: string }` |
| `getAllData` | 없음 | `{ students: Student[], hiddenRules: HiddenRules }` |
| `listHistory` | 없음 | `string[]` (최신순, 최대 100개) |
| `loadHistory` | `{ sheetName: string }` | `HistoryRow[]` |
| `saveToSheet` | `{ assignments: HistoryRow[] }` | `{ sheetName: string }` |

### 3.5 오류 코드
| code | 의미 | 웹 안내 |
|---|---|---|
| `TOKEN_NOT_SET` | 스크립트에 토큰이 아직 없다 | 시트 메뉴 `ClassSeat > API 토큰 발급`을 실행하세요 |
| `INVALID_TOKEN` | 토큰이 틀렸다 | 설정창의 토큰을 다시 붙여 넣으세요 |
| `BAD_REQUEST` | 형식 오류 또는 크기 초과 | 새로고침 후 다시 시도 |
| `NOT_FOUND` | 시트·기록이 없다 | 시트 탭 이름을 확인하세요 |
| `FORBIDDEN_SHEET` | 허용하지 않는 시트 이름 | (내부 오류) |
| `BUSY` | 다른 저장이 진행 중이다 | 잠시 후 다시 시도 |
| `INTERNAL` | 그 밖의 서버 오류 | Apps Script 실행 로그를 확인하세요 |

옛 GAS(v3.0)는 `ok` 필드 없이 응답하거나 `Unknown action`을 돌려준다. 웹은 이것을 `OUTDATED_BACKEND`로 분류해 "GAS 코드를 v3.1로 업데이트하세요"라고 안내한다.

## 4. 데이터 모델

```ts
type Gender = '남' | '여' | '';
interface Student { id: string; name: string; gender: Gender; details: string; note: string }
interface HiddenRules {           // hidden 시트 A~E열, 2행부터
  avoidPairs: string[];           // A: "홍길동,김철수" (앙숙: 인접 금지)
  forcePairs: string[];           // B: "홍길동,김영희" (단짝: 인접 필수)
  noBackRow: string[];            // C: 이름 (맨 뒷줄 금지)
  forceFrontRow: string[];        // D: 이름 (1~2줄)
  forceFirstRow: string[];        // E: 이름 (1줄)
}
interface Seat { id: string; num: number; x: number; y: number }   // id = "seat-{num}"
interface HistoryRow { seatId: string; studentName: string; studentId: string; gender: Gender; isFixed: boolean }
interface Settings { apiUrl: string; token: string; sheetUrl?: string; updatedAt: string }  // localStorage "classseat_settings"
```

- 학생 명렬 시트는 1행 머리글, B열 번호, C열 이름, D열 성별, E열 특이사항, F열 비고다(기존과 같다).
- 쌍 구분자는 `,`, `/`, `·`, 공백을 모두 받는다.

## 5. 보안 설계

### 5.1 인증(API 토큰)
- `setupToken()`(시트 메뉴 `ClassSeat > API 토큰 발급`)이 `Utilities.getUuid()` 두 개를 이어 붙인 64자 안팎의 무작위 문자열을 만들어 `PropertiesService.getScriptProperties()`의 `API_TOKEN`에 저장하고 대화상자로 보여 준다.
- `ClassSeat > API 토큰 다시 발급`은 새 토큰으로 바꾼다(유출이 의심될 때).
- 모든 POST는 토큰을 길이까지 일정 시간에 비교한 뒤 처리한다.
- 토큰은 URL에 넣지 않는다(브라우저 기록·로그에 남지 않게).
- 웹은 토큰을 localStorage `classseat_settings`에 저장한다. 교사 본인 기기 기준이고, 공용 PC용 "데이터 지우기"를 제공한다.

### 5.2 GAS 방어
- 스프레드시트는 `getActiveSpreadsheet()`만 쓴다. 이 값이 없으면(standalone 배포) `INTERNAL`과 함께 "시트에서 Apps Script를 열어 배포하세요"라고 안내한다.
- `loadHistory`: 이름에 `배치결과`가 들어가야 하고, 시스템 시트 이름이면 거부한다.
- `saveToSheet`: assignments는 배열 1~300개, 문자열 필드는 100자 이하다. `=+-@`와 탭으로 시작하는 값 앞에는 `'`를 붙인다. `LockService.getScriptLock().waitLock(10000)`을 쓴다.
- 오류 메시지에는 내부 예외를 넣지 않는다(`console.error`로 실행 로그에만 남긴다).

### 5.3 웹 방어
- `apiUrl` 검증 정규식: `^https://script\.google\.com/macros/s/[A-Za-z0-9_-]{20,}/exec$`. 검증에 실패하면 저장할 수 없다.
- 토큰 형식: 16~128자의 `[A-Za-z0-9_-]`.
- 학생 이름 등은 React 텍스트 노드로만 출력한다(`dangerouslySetInnerHTML` 금지).
- `import.meta.env.VITE_*` 사용을 없앤다.

### 5.4 호스팅 헤더(firebase.json, `**`)
```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
  img-src 'self' data: blob:; font-src 'self' data:; media-src https://actions.google.com;
  connect-src https://script.google.com https://script.googleusercontent.com;
  worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'none'; object-src 'none'
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
```
- `index.html`은 `Cache-Control: no-cache`, `/assets/**`는 `public, max-age=31536000, immutable`로 둔다.

## 6. 성능 요구
- 배치 탐색은 최대 3000회를 시도하고, 위반 0이면 즉시 끝낸다. 30명, 30석 기준 메인 스레드에서 2초 이내.
- 벌점 계산에서 좌석 행 인덱스와 인접 관계를 탐색 전에 한 번만 계산한다(O(n²) 사전 계산).

## 7. 테스트 전략
| 대상 | 방법 | 핵심 케이스 |
|---|---|---|
| `lib/seatSolver.js` | Vitest, 고정 시드 난수 | 정상 배치, 학생 > 좌석(unplaced), 성별 지정석, 고정석 유지, 앙숙 비인접, 단짝 인접, 맨앞 규칙, 예외 없음 |
| `lib/noteParser.js` | Vitest | 키워드별 분류, `키큼` → preferBack, `뒷자리 제외` → noBack, 짝 정규식, hidden 쌍 구분자 |
| `services/api.js` | Vitest + fetch mock | URL·토큰 검증, 미설정 시 fetch 0회, 오류 코드 매핑, 옛 백엔드 감지 |
| `store.js` | Vitest | `commitArrangement`만 lastAssignments를 바꿈, `pruneToSeats`, v4 → v5 migrate |
| 통합 | 빌드 후 미리보기 브라우저 확인 | 미설정 배너, 설정창 검증, 배치, 레이아웃 전환 |

## 8. 배포
1. `npm ci && npm run lint && npm test && npm run build`
2. `grep -r "AKfycb" dist/`의 결과가 비어 있는지 확인
3. `npm run deploy`(Firebase CLI 로그인 필요, 사용자가 실행)
4. GAS: 시트의 Apps Script에 `gas/Code.js`를 붙여 넣고 → `새 배포` → 옛 배포는 보관
