/**
 * ClassSeat Manager v3.1 - Apps Script 백엔드
 *
 * 사용 조건
 *  - 반드시 "복사한 시트"의 [확장 프로그램 > Apps Script]에 붙여 넣어 쓴다(시트에 묶인 스크립트).
 *  - 웹 앱 배포: 실행 계정 = 나, 액세스 = 모든 사용자.
 *  - 모든 요청은 API 토큰으로 확인한다. 토큰은 시트 메뉴 [ClassSeat > API 토큰 발급]으로 만든다.
 *
 * 보안 원칙
 *  - 다른 시트를 열지 않는다(getActiveSpreadsheet만 사용, sheetId 파라미터 무시).
 *  - 오류 응답에 내부 예외 문구를 넣지 않는다(실행 로그에만 남긴다).
 */

const VERSION = '3.1';
const TOKEN_KEY = 'API_TOKEN';
const SYSTEM_SHEETS = ['학생 명렬', '학생명렬', 'hidden'];
const HISTORY_KEYWORD = '배치결과';
const TIME_ZONE = 'Asia/Seoul';
const MAX_ROWS = 300;
const MAX_TEXT = 100;
const MAX_HISTORY_LIST = 100;

/** 업무 오류(사용자에게 코드와 문구를 그대로 보여 줘도 되는 오류) */
class AppError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// ───────────────────────── 메뉴·토큰 ─────────────────────────

function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('ClassSeat')
      .addItem('API 토큰 발급/보기', 'showToken')
      .addItem('API 토큰 다시 발급', 'rotateToken')
      .addToUi();
  } catch (err) {
    console.error('onOpen 실패', err);
  }
}

/** 토큰이 없으면 새로 만들고, 있으면 그대로 보여 준다. */
function showToken() {
  let token = getStoredToken_();
  if (!token) {
    token = createToken_();
    PropertiesService.getScriptProperties().setProperty(TOKEN_KEY, token);
  }
  showTokenDialog_(token, '아래 토큰을 웹 설정창의 "API 토큰"에 붙여 넣으세요.');
}

/** 유출이 의심될 때: 새 토큰으로 바꾼다. 기존 토큰은 즉시 무효가 된다. */
function rotateToken() {
  const token = createToken_();
  PropertiesService.getScriptProperties().setProperty(TOKEN_KEY, token);
  showTokenDialog_(token, '새 토큰으로 바꿨습니다. 이전 토큰은 더 이상 쓸 수 없습니다. 웹 설정창에 새 토큰을 붙여 넣으세요.');
}

function createToken_() {
  return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
}

function getStoredToken_() {
  return PropertiesService.getScriptProperties().getProperty(TOKEN_KEY) || '';
}

function showTokenDialog_(token, guide) {
  try {
    const ui = SpreadsheetApp.getUi();
    ui.alert('ClassSeat API 토큰', guide + '\n\n' + token + '\n\n토큰은 비밀번호와 같습니다. 다른 사람에게 알려 주지 마세요.', ui.ButtonSet.OK);
  } catch {
    // 편집기에서 직접 실행하는 등 UI가 없을 때는 실행 로그로 보여 준다.
    Logger.log('API 토큰: ' + token);
  }
}

/** 길이까지 포함해 문자열 전체를 훑는 비교(조기 종료 없음). */
function safeEqual_(a, b) {
  const x = String(a);
  const y = String(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) {
    diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  }
  return diff === 0;
}

function checkToken_(given) {
  const stored = getStoredToken_();
  if (!stored) {
    throw new AppError('TOKEN_NOT_SET', "토큰이 아직 없습니다. 시트 메뉴 'ClassSeat > API 토큰 발급'을 실행하세요.");
  }
  if (typeof given !== 'string' || !safeEqual_(given, stored)) {
    throw new AppError('INVALID_TOKEN', 'API 토큰이 올바르지 않습니다.');
  }
}

// ───────────────────────── 진입점 ─────────────────────────

/** 상태 확인용. 학생 데이터는 절대 내보내지 않는다. */
function doGet() {
  return json_({ ok: true, service: 'classseat', version: VERSION });
}

function doPost(e) {
  try {
    const req = parseRequest_(e);
    checkToken_(req.token);
    const ss = getSpreadsheet_();
    return json_({ ok: true, data: route_(ss, req.action, req.payload) });
  } catch (err) {
    return json_(toErrorBody_(err));
  }
}

function parseRequest_(e) {
  let req;
  try {
    req = JSON.parse(e && e.postData && e.postData.contents);
  } catch {
    throw new AppError('BAD_REQUEST', '요청 형식이 올바르지 않습니다.');
  }
  if (!req || typeof req !== 'object' || typeof req.action !== 'string') {
    throw new AppError('BAD_REQUEST', '요청 형식이 올바르지 않습니다.');
  }
  const payload = req.payload && typeof req.payload === 'object' ? req.payload : {};
  return { action: req.action, token: req.token, payload: payload };
}

function route_(ss, action, payload) {
  switch (action) {
    case 'ping':
      return { version: VERSION, studentCount: getStudents_(ss).length, sheetName: ss.getName() };
    case 'getAllData':
      return { students: getStudents_(ss), hiddenRules: getHiddenRules_(ss) };
    case 'listHistory':
      return listHistory_(ss);
    case 'loadHistory':
      return loadHistory_(ss, payload.sheetName);
    case 'saveToSheet':
      return saveToSheet_(ss, payload);
    default:
      throw new AppError('BAD_REQUEST', '지원하지 않는 요청입니다.');
  }
}

function toErrorBody_(err) {
  if (err instanceof AppError) {
    return { ok: false, error: { code: err.code, message: err.message } };
  }
  console.error('처리 중 오류', err && err.stack ? err.stack : err);
  return { ok: false, error: { code: 'INTERNAL', message: '서버 처리 중 오류가 발생했습니다.' } };
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function getSpreadsheet_() {
  let ss = null;
  try {
    ss = SpreadsheetApp.getActiveSpreadsheet();
  } catch {
    ss = null;
  }
  if (!ss) {
    throw new AppError('INTERNAL', '시트에 묶인 스크립트가 아닙니다. 복사한 시트에서 [확장 프로그램 > Apps Script]를 열어 배포하세요.');
  }
  return ss;
}

// ───────────────────────── 데이터 읽기 ─────────────────────────

function normalizeGender_(value) {
  const v = String(value === null || value === undefined ? '' : value).trim().toLowerCase();
  if (['남', '남자', '남학생', 'm', 'male', 'boy'].indexOf(v) >= 0) return '남';
  if (['여', '여자', '여학생', 'f', 'female', 'girl'].indexOf(v) >= 0) return '여';
  return '';
}

function toText_(value) {
  return value === null || value === undefined ? '' : String(value).trim();
}

/** 열 위치(B~F)는 기존 시트와 같다: B=번호, C=이름, D=성별, E=특이사항, F=비고 */
function getStudents_(ss) {
  const sheet = ss.getSheetByName('학생 명렬') || ss.getSheetByName('학생명렬') || ss.getSheets()[0];
  if (!sheet) return [];
  const data = sheet.getDataRange().getValues();
  const students = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (!row[1]) continue;
    students.push({
      id: toText_(row[1]),
      name: toText_(row[2]),
      gender: normalizeGender_(row[3]),
      details: toText_(row[4]),
      note: toText_(row[5]),
    });
  }
  return students;
}

/** hidden 시트 A~E열, 2행부터 */
function getHiddenRules_(ss) {
  const rules = { avoidPairs: [], forcePairs: [], noBackRow: [], forceFrontRow: [], forceFirstRow: [] };
  const sheet = ss.getSheetByName('hidden');
  if (!sheet) return rules;
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    if (row[0]) rules.avoidPairs.push(toText_(row[0]));
    if (row[1]) rules.forcePairs.push(toText_(row[1]));
    if (row[2]) rules.noBackRow.push(toText_(row[2]));
    if (row[3]) rules.forceFrontRow.push(toText_(row[3]));
    if (row[4]) rules.forceFirstRow.push(toText_(row[4]));
  }
  return rules;
}

function isHistoryName_(name) {
  return SYSTEM_SHEETS.indexOf(name) < 0 && name.indexOf(HISTORY_KEYWORD) >= 0;
}

/** 시트 탭을 거꾸로(최근 추가 순) 최대 100개 */
function listHistory_(ss) {
  return ss
    .getSheets()
    .map(function (s) { return s.getName(); })
    .filter(isHistoryName_)
    .reverse()
    .slice(0, MAX_HISTORY_LIST);
}

function loadHistory_(ss, sheetName) {
  if (typeof sheetName !== 'string' || !sheetName || sheetName.length > MAX_TEXT) {
    throw new AppError('BAD_REQUEST', '시트 이름이 올바르지 않습니다.');
  }
  if (!isHistoryName_(sheetName)) {
    throw new AppError('FORBIDDEN_SHEET', '불러올 수 없는 시트입니다.');
  }
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    throw new AppError('NOT_FOUND', '배치 기록 시트를 찾을 수 없습니다.');
  }
  const data = sheet.getDataRange().getValues();
  const rows = [];
  for (let i = 1; i < data.length && rows.length < MAX_ROWS; i++) {
    const row = data[i];
    if (!row[0]) continue;
    rows.push({
      seatId: unsanitizeCell_(row[0]),
      studentName: unsanitizeCell_(row[1]),
      studentId: unsanitizeCell_(row[2]),
      gender: normalizeGender_(row[3]),
      isFixed: row[4] === '고정',
    });
  }
  return rows;
}

// ───────────────────────── 데이터 쓰기 ─────────────────────────

/** 문자열화 + 100자 제한 + 수식 주입 방지(= + - @ 탭 CR로 시작하면 ' 접두) */
function sanitizeCell_(value) {
  let s = value === null || value === undefined ? '' : String(value);
  if (s.length > MAX_TEXT) s = s.substring(0, MAX_TEXT);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return s;
}

/** 저장할 때 붙인 ' 접두를 불러올 때 되돌린다. */
function unsanitizeCell_(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return /^'[=+\-@\t\r]/.test(s) ? s.substring(1) : s;
}

function validateAssignments_(list) {
  if (!Array.isArray(list) || list.length < 1 || list.length > MAX_ROWS) {
    throw new AppError('BAD_REQUEST', '저장할 배치 데이터가 올바르지 않습니다.');
  }
  return list.map(function (a) {
    if (!a || typeof a !== 'object') {
      throw new AppError('BAD_REQUEST', '저장할 배치 데이터가 올바르지 않습니다.');
    }
    [a.seatId, a.studentName, a.studentId, a.gender].forEach(function (f) {
      if (f !== null && f !== undefined && (typeof f === 'object' || String(f).length > MAX_TEXT)) {
        throw new AppError('BAD_REQUEST', '저장할 배치 데이터가 올바르지 않습니다.');
      }
    });
    return [
      sanitizeCell_(a.seatId),
      sanitizeCell_(a.studentName),
      sanitizeCell_(a.studentId),
      sanitizeCell_(normalizeGender_(a.gender)),
      a.isFixed === true ? '고정' : '일반',
    ];
  });
}

/** 같은 이름이 있으면 덮어쓰지 않고 " (2)", " (3)"을 붙인다. */
function uniqueSheetName_(ss, base) {
  if (!ss.getSheetByName(base)) return base;
  for (let n = 2; n < 1000; n++) {
    const candidate = base + ' (' + n + ')';
    if (!ss.getSheetByName(candidate)) return candidate;
  }
  throw new AppError('BUSY', '같은 이름의 기록이 너무 많습니다. 잠시 후 다시 시도하세요.');
}

function saveToSheet_(ss, payload) {
  const rows = validateAssignments_(payload.assignments);

  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);
  } catch {
    throw new AppError('BUSY', '다른 저장이 진행 중입니다. 잠시 후 다시 시도하세요.');
  }
  try {
    const now = new Date();
    const month = Number(Utilities.formatDate(now, TIME_ZONE, 'M'));
    const timeStr = Utilities.formatDate(now, TIME_ZONE, 'MM.dd HH:mm');
    const sheetName = uniqueSheetName_(ss, month + '월달 ' + HISTORY_KEYWORD + ' (' + timeStr + ')');

    const sheet = ss.insertSheet(sheetName);
    const headers = ['좌석ID', '학생이름', '학생번호', '성별', '고정여부'];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setBackground('#f3f4f6').setFontWeight('bold');
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
    SpreadsheetApp.flush();
    return { sheetName: sheetName };
  } finally {
    lock.releaseLock();
  }
}
