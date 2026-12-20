// 엑셀 로컬판의 순수 데이터 규칙(파일 입출력 없음). gas/Code.js 의 규칙과 같은 의미를 갖는다.
import { normalizeGender } from '../../lib/noteParser';
import { ApiError } from '../../services/api';

export const STUDENT_SHEET_NAMES = ['학생 명렬', '학생명렬'];
export const HIDDEN_SHEET_NAME = 'hidden';
export const HISTORY_KEYWORD = '배치결과';
export const HISTORY_HEADERS = ['좌석ID', '학생이름', '학생번호', '성별', '고정여부'];
export const MAX_ROWS = 300;
export const MAX_TEXT = 100;
export const MAX_HISTORY_LIST = 100;
export const MAX_SHEET_NAME = 31;

const BAD_ASSIGNMENTS = '저장할 배치 데이터가 올바르지 않습니다.';

const pad2 = (n) => String(n).padStart(2, '0');

/** 셀 값 → 앞뒤 공백을 뺀 문자열. 숫자 1001 → "1001"(지수 표기 없음), 날짜 → 로컬 yyyy-mm-dd, 불리언 → TRUE/FALSE, 빈 칸 → "" */
export function cellText(value) {
    if (value === null || value === undefined) return '';
    if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) return '';
        return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
    }
    if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
    if (typeof value === 'number') {
        if (!Number.isFinite(value)) return '';
        const plain = String(value);
        if (!/e/i.test(plain)) return plain;
        return value.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 });
    }
    return String(value).trim();
}

/** 탭 이름 비교용: 앞뒤·가운데 공백을 모두 없애고 소문자로 */
const looseName = (name) => String(name ?? '').replace(/\s+/g, '').toLowerCase();
const trimLower = (name) => String(name ?? '').trim().toLowerCase();

const isHiddenName = (name) => trimLower(name) === HIDDEN_SHEET_NAME;

/** 읽은 시트 목록 [{sheet, data}] 에서 이름으로 찾는다(정확히 같은 이름 우선, 없으면 앞뒤 공백·대소문자 무시). 없으면 null */
export function findSheet(sheets, name) {
    const list = Array.isArray(sheets) ? sheets : [];
    const exact = list.find((s) => s && s.sheet === name);
    if (exact) return exact;
    const key = trimLower(name);
    return list.find((s) => s && trimLower(s.sheet) === key) || null;
}

/**
 * 시트 목록에서 학생 탭·hidden 탭을 고른다.
 * 학생 탭: '학생 명렬' → '학생명렬'(공백·대소문자 무시) → 없으면 hidden이 아닌 첫 탭(fallback).
 * hidden 탭을 학생 탭으로 쓰는 일은 없다.
 */
export function resolveSheets(sheets) {
    const list = (Array.isArray(sheets) ? sheets : []).filter(Boolean);
    const hiddenSheet = list.find((s) => isHiddenName(s.sheet)) || null;
    const candidates = list.filter((s) => !isHiddenName(s.sheet));
    let studentSheet = candidates.find((s) => trimLower(s.sheet) === '학생 명렬')
        || candidates.find((s) => STUDENT_SHEET_NAMES.some((n) => looseName(n) === looseName(s.sheet)))
        || null;
    let studentSheetFallback = false;
    if (!studentSheet && candidates.length > 0) {
        studentSheet = candidates[0];
        studentSheetFallback = true;
    }
    return { studentSheet, studentSheetFallback, hiddenSheet, hiddenMissing: !hiddenSheet };
}

/** 학생 탭 고르기(하위 호환). 없으면 null */
export function pickStudentSheet(sheets) {
    return resolveSheets(sheets).studentSheet;
}

const HEADER_SCAN_ROWS = 10;

/** 머리글 행: 처음 10행 중 '학번' 또는 '이름' 칸이 있는 첫 행. 없으면 0 */
export function detectHeaderRow(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const limit = Math.min(list.length, HEADER_SCAN_ROWS);
    for (let i = 0; i < limit; i++) {
        const row = Array.isArray(list[i]) ? list[i] : [];
        if (row.some((c) => { const t = cellText(c); return t === '학번' || t === '이름'; })) return i;
    }
    return 0;
}

/**
 * 학생 탭 행 분석. 머리글 다음 행부터 읽는다. A 번호, B 학번(비면 건너뜀), C 이름, D 성별, E 특이사항, F 비고.
 * 반환: { students, skippedRows(엑셀 행 번호), duplicateIds, dateIdCount, headerRow(0부터) }
 * 학번이 같으면 먼저 나온 학생만 남기고 나머지는 duplicateIds에 담는다.
 */
export function analyzeStudentRows(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const headerRow = detectHeaderRow(list);
    const students = [];
    const skippedRows = [];
    const duplicateIds = [];
    const seen = new Set();
    let dateIdCount = 0;
    for (let i = headerRow + 1; i < list.length; i++) {
        const row = Array.isArray(list[i]) ? list[i] : [];
        const id = cellText(row[1]);
        if (!id) {
            // 완전히 빈 줄은 무시하고, 이름 등이 있는데 학번만 없는 줄만 알린다.
            if ([2, 3, 4, 5].some((c) => cellText(row[c]))) skippedRows.push(i + 1);
            continue;
        }
        if (seen.has(id)) {
            if (!duplicateIds.includes(id)) duplicateIds.push(id);
            continue;
        }
        seen.add(id);
        if (row[1] instanceof Date) dateIdCount += 1;
        students.push({
            id,
            name: cellText(row[2]),
            gender: normalizeGender(row[3]),
            details: cellText(row[4]),
            note: cellText(row[5]),
        });
    }
    return { students, skippedRows, duplicateIds, dateIdCount, headerRow };
}

/** 학생 탭 행 → 학생 배열(하위 호환) */
export function rowsToStudents(rows) {
    return analyzeStudentRows(rows).students;
}

const listLimited = (items, max, suffix = '') => {
    const shown = items.slice(0, max).join(', ');
    return items.length > max ? `${shown} 외 ${items.length - max}개${suffix}` : `${shown}${suffix}`;
};

/** 읽은 결과 → 선생님께 보여 줄 안내 문구 목록 */
export function buildStudentWarnings({ analysis, studentSheetName, studentSheetFallback, hiddenMissing }) {
    const warnings = [];
    if (studentSheetFallback) {
        warnings.push(`'학생명렬' 탭을 찾지 못해 첫 번째 탭(${studentSheetName})을 읽었어요`);
    }
    if (analysis?.skippedRows?.length) {
        const rows = analysis.skippedRows;
        warnings.push(`학번(B열)이 비어 있는 ${rows.length}개 행을 건너뛰었어요: ${listLimited(rows, 10, '').replace(/(\d)$/, '$1행')}`);
    }
    if (analysis?.duplicateIds?.length) {
        warnings.push(`학번이 같은 학생이 있어요: ${listLimited(analysis.duplicateIds, 10)} (먼저 나온 학생만 썼어요)`);
    }
    if (analysis?.dateIdCount > 0) {
        warnings.push(`학번 칸이 날짜로 되어 있어요(${analysis.dateIdCount}명). 엑셀에서 B열을 '텍스트' 서식으로 바꿔 주세요`);
    }
    if (hiddenMissing) warnings.push('hidden 탭이 없어서 특별 규칙 없이 배치해요');
    return warnings;
}

export const emptyHiddenRules = () => ({
    avoidPairs: [],
    forcePairs: [],
    noBackRow: [],
    forceFrontRow: [],
    forceFirstRow: [],
});

/** hidden 탭 행 → 규칙. 2행부터 A~E열, 빈 칸은 건너뜀. rows 가 없으면(탭 없음) 빈 규칙 */
export function rowsToHiddenRules(rows) {
    const rules = emptyHiddenRules();
    if (!Array.isArray(rows)) return rules;
    const keys = ['avoidPairs', 'forcePairs', 'noBackRow', 'forceFrontRow', 'forceFirstRow'];
    for (let i = 1; i < rows.length; i++) {
        const row = Array.isArray(rows[i]) ? rows[i] : [];
        keys.forEach((key, col) => {
            const text = cellText(row[col]);
            if (text) rules[key].push(text);
        });
    }
    return rules;
}

/** 기준 이름: "{M}월달 배치결과 ({MM.dd} {HH}-{mm})" — 엑셀 탭 이름에는 ':'를 쓸 수 없어 '-'를 쓴다. */
export function baseHistorySheetName(date = new Date()) {
    const d = date instanceof Date ? date : new Date(date);
    return `${d.getMonth() + 1}월달 ${HISTORY_KEYWORD} (${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${pad2(d.getHours())}-${pad2(d.getMinutes())})`;
}

/** 탭 이름 → 엑셀 규칙에 맞게 정리(금지 문자 치환, 31자 제한) */
export function sanitizeSheetName(name, suffix = '') {
    const cleaned = String(name ?? '').replace(/:/g, '-').replace(/[\\/?*[\]]/g, '-');
    return cleaned.slice(0, Math.max(1, MAX_SHEET_NAME - suffix.length)) + suffix;
}

/** 같은 이름이 있으면 " (2)", " (3)"… 을 붙인다(대소문자 구분 없이 비교, 최대 31자). */
export function uniqueSheetName(base, existingNames = []) {
    const taken = new Set((existingNames || []).map((n) => String(n).toLowerCase()));
    const first = sanitizeSheetName(base);
    if (!taken.has(first.toLowerCase())) return first;
    for (let n = 2; n < 1000; n++) {
        const candidate = sanitizeSheetName(base, ` (${n})`);
        if (!taken.has(candidate.toLowerCase())) return candidate;
    }
    throw new ApiError('BUSY', '같은 이름의 기록이 너무 많습니다. 잠시 후 다시 시도하세요.');
}

export function buildHistorySheetName(date, existingNames) {
    return uniqueSheetName(baseHistorySheetName(date), existingNames);
}

/** 저장할 배치 목록 검증: 1~300행, 각 값 100자 이하, 객체 값 금지. 실패하면 ApiError('BAD_REQUEST') */
export function validateAssignments(list) {
    if (!Array.isArray(list) || list.length < 1 || list.length > MAX_ROWS) {
        throw new ApiError('BAD_REQUEST', BAD_ASSIGNMENTS);
    }
    return list.map((a) => {
        if (!a || typeof a !== 'object') throw new ApiError('BAD_REQUEST', BAD_ASSIGNMENTS);
        [a.seatId, a.studentName, a.studentId, a.gender].forEach((f) => {
            if (f !== null && f !== undefined && (typeof f === 'object' || String(f).length > MAX_TEXT)) {
                throw new ApiError('BAD_REQUEST', BAD_ASSIGNMENTS);
            }
        });
        return [
            cellText(a.seatId),
            cellText(a.studentName),
            cellText(a.studentId),
            normalizeGender(a.gender),
            a.isFixed === true ? '고정' : '일반',
        ];
    });
}

/** 기록 탭 데이터(머리글 포함) = [머리글, ...검증된 행] */
export function historyObjectsToRows(list) {
    return [HISTORY_HEADERS.slice(), ...validateAssignments(list)];
}

/** 기록 탭 행 → 객체 배열(웹 loadHistory 와 같은 모양). 1행은 머리글, 좌석ID가 빈 행은 건너뜀 */
export function historyRowsToObjects(rows) {
    const out = [];
    const list = Array.isArray(rows) ? rows : [];
    for (let i = 1; i < list.length && out.length < MAX_ROWS; i++) {
        const row = Array.isArray(list[i]) ? list[i] : [];
        const seatId = cellText(row[0]);
        if (!seatId) continue;
        out.push({
            seatId,
            studentName: cellText(row[1]),
            studentId: cellText(row[2]),
            gender: normalizeGender(row[3]),
            isFixed: cellText(row[4]) === '고정',
        });
    }
    return out;
}

/** 기록 목록: 이름에 '배치결과'가 든 탭, 최근 추가 순(파일 안 순서의 역순), 최대 100개 */
export function filterHistoryNames(names) {
    return (Array.isArray(names) ? names : [])
        .map((n) => String(n))
        .filter((n) => n.includes(HISTORY_KEYWORD))
        .reverse()
        .slice(0, MAX_HISTORY_LIST);
}

/** 읽은 시트의 셀 → 다시 쓸 수 있는 셀(기존 탭 보존용) */
export function toWritableCell(value) {
    if (value === null || value === undefined || value === '') return null;
    if (value instanceof Date) return { value, type: Date, format: 'yyyy-mm-dd hh:mm' };
    if (typeof value === 'number') return { value, type: Number };
    if (typeof value === 'boolean') return { value, type: Boolean };
    return { value: String(value), type: String };
}
