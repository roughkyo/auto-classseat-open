# 04. 웹서비스 배포판 완성 (Web Service Deployment)

**작성일**: 2026-01-26  
**목적**: 대한민국 모든 선생님이 로그인 없이 자유롭게 사용할 수 있는 웹서비스로 전환

## 📋 구현 목표

ClassSeat Manager를 로그인 없이 누구나 사용할 수 있는 웹서비스로 전환하여, 대한민국의 모든 선생님들이 쉽게 접근하고 활용할 수 있도록 한다.

## ✅ 완료된 작업

### 1. UI 컴포넌트 추가

#### 1.1 HelpModal 컴포넌트 (`src/components/HelpModal.jsx`)
- **목적**: 사용법을 단계별로 안내하는 모달창
- **주요 기능**:
  - 3단계 사용 가이드 (시트 복사 → 설정 → 배치 시작)
  - 각 단계별 상세 설명 및 체크리스트
  - 추가 팁 섹션
  - 모던하고 시각적인 디자인

#### 1.2 SettingsModal 컴포넌트 (`src/components/SettingsModal.jsx`)
- **목적**: 사용자가 구글 시트 정보를 입력하고 저장
- **주요 기능**:
  - 학생 명렬 시트 URL 입력
  - GAS 웹앱 배포 URL 입력
  - 상세 명세서(hidden) 시트 URL 입력
  - 시트 ID 자동 추출 및 검증
  - localStorage에 설정 저장
  - 저장 후 자동 새로고침

### 2. MainPage 업데이트

#### 2.1 헤더 버튼 추가
```javascript
<button onClick={() => setShowHelpModal(true)}>
    <BookOpen size={16} /> 사용법
</button>
<button onClick={() => setShowSettingsModal(true)}>
    <Settings size={16} /> 설정
</button>
```

#### 2.2 스프레드시트 복사 섹션 추가
- 좌측 사이드바 최상단에 배치
- 2개의 복사 버튼:
  1. **학생 명렬 및 배치결과**: `https://docs.google.com/.../copy`
  2. **상세 명세서 (hidden)**: `https://docs.google.com/.../copy`
- 새 창으로 Google Sheets 복사 페이지 열기

### 3. API 서비스 개선 (`src/services/api.js`)

#### 3.1 동적 API URL 지원
```javascript
function getApiUrl() {
    const settings = localStorage.getItem('classseat_settings');
    if (settings) {
        const parsed = JSON.parse(settings);
        if (parsed.apiUrl) return parsed.apiUrl;
    }
    return import.meta.env.VITE_API_URL || '';
}
```

#### 3.2 시트 ID 동적 전달
- `getAllData()`: studentSheetId, hiddenSheetId를 URL 파라미터로 전달
- `saveToSheet()`: historySheetId를 POST 바디의 params에 포함
- `listHistory()`: historySheetId를 URL 파라미터로 전달
- `loadHistory()`: historySheetId를 URL 파라미터로 전달

#### 3.3 설정 관리 함수 추가
```javascript
getSettings() // 저장된 설정 반환
isConfigured() // 설정 완료 여부 확인
```

### 4. GAS 코드 개선 (`gas/Code.js`)

#### 4.1 동적 시트 ID 지원
```javascript
const DEFAULT_STUDENT_SHEET_ID = '1Rjxf6jR_...';
const DEFAULT_HIDDEN_SHEET_ID = '1RDgOwlLd...';
const DEFAULT_HISTORY_SHEET_ID = '1Rjxf6jR_...';

function getSheetId(params, paramName, defaultId) {
    return params[paramName] || defaultId;
}
```

#### 4.2 파라미터 전달 체계 구축
- `doGet()`: URL 파라미터에서 시트 ID 추출
- `doPost()`: POST 바디의 params 객체에서 시트 ID 추출
- 모든 함수에 params 매개변수 추가

### 5. README 업데이트

#### 5.1 웹서비스 사용 가이드 작성
- 6단계 상세 가이드:
  1. 스프레드시트 복사
  2. GAS 배포
  3. 시트 정보 설정
  4. 학생 정보 입력
  5. 숨겨진 규칙 설정
  6. 자리 배치 시작

#### 5.2 특이사항 키워드 정리
- `맨앞`, `첫줄`: 첫 번째 줄 고정
- `앞자리`, `시력`: 앞쪽 2줄 이내
- `뒷자리`, `키큼`: 뒷줄 배치
- `[이름]와 짝`: 짝꿍 지정

#### 5.3 보안 및 개인정보 섹션 추가
- 데이터는 사용자의 구글 드라이브에만 저장
- localStorage 활용으로 서버 전송 없음
- 권한 설정 가이드

## 🔄 데이터 흐름

### 초기 설정 플로우
```
1. 사용자가 시트 복사 버튼 클릭
   → Google Sheets 복사 페이지 열림
   
2. GAS 배포
   → 웹 앱 URL 생성
   
3. 설정 모달에서 정보 입력
   → localStorage에 저장
   {
     "studentSheetUrl": "https://...",
     "apiUrl": "https://script.google.com/...",
     "hiddenSheetUrl": "https://...",
     "updatedAt": "2026-01-26T..."
   }
   
4. 페이지 새로고침
   → 설정 적용
```

### 데이터 로딩 플로우
```
1. MainPage useEffect 실행
   
2. api.getAllData() 호출
   ↓
   localStorage에서 설정 로드
   ↓
   시트 ID 추출
   ↓
   GET /exec?action=getAllData&studentSheetId=...&hiddenSheetId=...
   ↓
   GAS: getSheetId()로 시트 ID 결정
   ↓
   SpreadsheetApp.openById(sheetId)
   ↓
   학생 데이터 + 규칙 데이터 반환
   ↓
   프론트엔드 상태 업데이트
```

### 저장 플로우
```
1. handleSaveToSheet() 호출
   
2. api.saveToSheet(assignments) 호출
   ↓
   localStorage에서 설정 로드
   ↓
   시트 ID 추출
   ↓
   POST /exec
   {
     "action": "saveToSheet",
     "payload": { assignments: [...] },
     "params": { "historySheetId": "..." }
   }
   ↓
   GAS: 새 시트 생성 (예: "1월달 배치결과 (01.26 19:30)")
   ↓
   배치 데이터 저장
   ↓
   성공 메시지 반환
```

## 🎨 UI/UX 개선사항

### 모달 디자인
- **그라데이션 헤더**: 시각적 구분 강화
- **단계별 색상 코딩**: 
  - 1단계 (시트 복사): 파란색
  - 2단계 (설정): 보라색
  - 3단계 (배치): 초록색
- **아이콘 활용**: 각 섹션마다 관련 아이콘 표시
- **애니메이션**: Framer Motion으로 부드러운 등장/퇴장

### 메인 페이지 사이드바
- **스프레드시트 복사 섹션**: 
  - 초록색 그라데이션 배경
  - 2개의 명확한 버튼
  - 외부 링크 아이콘 표시
  
- **버튼 스타일링**:
  - 호버 효과: 배경색 변경
  - 클릭 효과: scale(0.95)
  - 시각적 피드백 강화

## 🔒 보안 고려사항

### localStorage 사용
- **장점**:
  - 서버 전송 불필요
  - 개인정보 보호
  - 오프라인 작동 가능
  
- **제한사항**:
  - 브라우저별 독립적 저장
  - 캐시 삭제 시 설정 초기화
  - 다른 기기 간 공유 불가

### 권장 보안 설정
- GAS 웹 앱: "나" 계정으로 실행
- 시트 공유: "읽기" 권한만 부여
- API URL은 공개되어도 문제없음 (GAS 권한으로 보호)

## 📊 테스트 체크리스트

### 기능 테스트
- [ ] 사용법 모달 정상 표시
- [ ] 설정 모달에서 URL 입력 및 저장
- [ ] 시트 ID 자동 추출 확인
- [ ] 스프레드시트 복사 버튼 작동
- [ ] 설정 저장 후 새로고침
- [ ] 저장된 설정으로 데이터 로드
- [ ] GAS 파라미터 전달 확인
- [ ] 배치 결과 저장
- [ ] 히스토리 불러오기

### 브라우저 호환성
- [ ] Chrome
- [ ] Edge
- [ ] Firefox
- [ ] Safari

### 반응형 테스트
- [ ] 1920x1080 (데스크톱)
- [ ] 1366x768 (노트북)
- [ ] 1024x768 (태블릿)

## 🚀 배포 준비사항

### 환경변수 설정
`.env` 파일은 개발용 fallback으로만 사용:
```env
VITE_API_URL=https://script.google.com/.../exec
```

실제 운영에서는 사용자가 설정 모달에서 직접 입력

### 빌드 및 배포
```bash
npm run build
# dist 폴더를 정적 호스팅 서비스에 배포
# - Vercel
# - Netlify
# - GitHub Pages
# - Firebase Hosting
```

## 💡 향후 개선 가능 사항

### 사용성 개선
- [ ] 설정 가져오기/내보내기 기능 (JSON 파일)
- [ ] 설정 QR 코드 생성 (다른 기기에서 쉽게 설정)
- [ ] 온보딩 튜토리얼 추가
- [ ] 비디오 가이드 링크

### 기능 확장
- [ ] 다중 학급 관리 (여러 시트 세트 지원)
- [ ] 배치 알고리즘 커스터마이징
- [ ] 프리셋 저장/불러오기
- [ ] 인쇄 최적화 레이아웃

### 성능 최적화
- [ ] API 응답 캐싱
- [ ] 이미지 저장 최적화
- [ ] 번들 사이즈 최소화

## 📝 결론

이번 업데이트로 ClassSeat Manager는 완전한 웹서비스로 전환되었습니다. 대한민국의 모든 선생님들이:

1. **로그인 없이** 즉시 사용 가능
2. **개인 데이터 완전 보호** (구글 드라이브 + localStorage)
3. **직관적인 UI/UX**로 쉽게 시작
4. **상세한 가이드**로 혼자서도 설정 가능

웹서비스 배포판은 기존의 모든 Pro 기능을 유지하면서도, 접근성과 사용 편의성을 크게 향상시켰습니다.

---

**완료 시각**: 2026-01-26  
**다음 단계**: 실제 배포 및 사용자 피드백 수집
