// 로컬 서버(app/server.ps1)와 통신하고 엑셀 파일을 읽고 쓰는 서비스. 웹판 api와 같은 이름의 함수를 제공한다.
import readExcelFile from 'read-excel-file/browser';
import writeExcelFile from 'write-excel-file/browser';
import { ApiError } from '../../services/api';
import {
    resolveSheets, findSheet, analyzeStudentRows, rowsToHiddenRules, buildStudentWarnings,
    buildHistorySheetName, historyObjectsToRows, historyRowsToObjects, filterHistoryNames,
    toWritableCell,
} from './excelData';

export { ApiError };

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const TIMEOUT_MS = 20000;
const SAVE_TIMEOUT_MS = 30000;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

export const STUDENT_FILE_NAME = '학생명렬.xlsx';
export const RECORDS_FILE_NAME = '자리배치_기록.xlsx';

// 서버가 보낸 문구는 쓰지 않고, 코드별로 이 앱의 안내 문구를 보여 준다.
const MESSAGES = {
    SERVER_DOWN: '자리배치 프로그램 창이 닫혀 있어요. 자리배치_실행.bat를 다시 실행해 주세요.',
    TIMEOUT: '응답이 너무 늦어요. 잠시 뒤 다시 시도해 주세요.',
    BAD_RESPONSE: '프로그램의 응답을 해석하지 못했어요. 자리배치_실행.bat를 다시 실행해 주세요.',
    UNAUTHORIZED: '자리배치_실행.bat를 다시 실행해 주세요. 검은 창이 열어 준 주소로만 접속할 수 있어요.',
    FORBIDDEN: '이 주소로는 접속할 수 없어요. 자리배치_실행.bat를 다시 실행해 주세요.',
    FILE_TOO_LARGE: '엑셀 파일이 너무 커요(20MB 초과).',
    NO_EXCEL: "학생명렬.xlsx 파일을 찾지 못했어요. 자리배치_실행.bat와 같은 폴더에 두고 '시트 다시 불러오기'를 눌러 주세요.",
    NO_STUDENTS: '학생명렬 탭에서 학생을 찾지 못했어요. B열(학번)에 값이 있는지 확인해 주세요.',
    NOT_FOUND: '자리배치_기록.xlsx 파일이나 해당 기록을 찾지 못했어요.',
    BAD_REQUEST: '저장할 내용이 올바르지 않아요. 새로고침한 뒤 다시 시도해 주세요.',
    FILE_LOCKED: '자리배치_기록.xlsx가 엑셀에서 열려 있어요. 엑셀을 닫고 다시 저장해 주세요.',
    STUDENT_BAD_EXCEL: '학생명렬.xlsx를 읽지 못했어요. 엑셀에서 열어 .xlsx 형식으로 다시 저장해 주세요.',
    RECORDS_BAD_EXCEL: '자리배치_기록.xlsx가 손상됐어요. app\\backup 폴더의 가장 최근 파일을 자리배치_기록.xlsx로 바꿔 주세요.',
    INTERNAL: '프로그램 안에서 오류가 났어요. 자리배치 프로그램 창의 메시지를 확인해 주세요.',
};

const fail = (code) => new ApiError(code, MESSAGES[code] || MESSAGES.INTERNAL);

// 응답 상태·본문의 오류 코드 → 이 앱의 오류
function errorFromStatus(status, bodyText) {
    if (status === 401) return fail('UNAUTHORIZED');
    if (status === 403) return fail('FORBIDDEN');
    if (status === 413) return fail('FILE_TOO_LARGE');
    if (status === 502 || status === 503 || status === 504) return fail('SERVER_DOWN');
    let code = '';
    try {
        const body = JSON.parse(bodyText);
        code = typeof body?.error?.code === 'string' ? body.error.code : '';
    } catch {
        return fail(status >= 500 ? 'INTERNAL' : 'BAD_RESPONSE');
    }
    return fail(MESSAGES[code] ? code : 'INTERNAL');
}

// 모든 서버 요청의 단일 진입점(상대 경로 /api/... 만 사용). 시간 제한은 본문을 다 읽을 때까지 적용된다.
// as: 'json' | 'bytes'. 같은 출처 요청이라 쿠키(세션)는 기본으로 함께 간다.
async function http(path, { method = 'GET', body, timeout = TIMEOUT_MS, as = 'json' } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
        const res = await fetch(path, {
            method,
            body,
            headers: body ? { 'Content-Type': XLSX_MIME } : undefined,
            cache: 'no-store',
            credentials: 'same-origin',
            signal: controller.signal,
        });
        if (!res.ok) throw errorFromStatus(res.status, await res.text().catch(() => ''));
        if (as === 'bytes') return await res.arrayBuffer();
        let parsed;
        try {
            parsed = JSON.parse(await res.text());
        } catch (err) {
            if (err && err.name === 'AbortError') throw err;
            if (err instanceof SyntaxError) throw fail('BAD_RESPONSE');
            throw err;
        }
        if (!parsed || typeof parsed !== 'object' || parsed.ok !== true) throw fail('BAD_RESPONSE');
        return parsed.data;
    } catch (err) {
        if (err instanceof ApiError) throw err;
        if (err && err.name === 'AbortError') throw fail('TIMEOUT');
        throw fail('SERVER_DOWN');
    } finally {
        clearTimeout(timer);
    }
}

const requestJson = (path, options) => http(path, { ...options, as: 'json' });
const requestBytes = (path) => http(path, { as: 'bytes' });

// xlsx 바이트 → [{ sheet, data }]. badCode: 읽기 실패 때 쓸 오류 코드
async function readWorkbook(buffer, badCode) {
    if (buffer.byteLength > MAX_FILE_BYTES) throw fail('FILE_TOO_LARGE');
    try {
        return await readExcelFile(buffer);
    } catch (err) {
        console.error('엑셀 읽기 실패', err);
        throw fail(badCode);
    }
}

// 학생 파일 → { students, hiddenRules, warnings }. 학생이 한 명도 없으면 NO_STUDENTS
async function loadStudentData() {
    const sheets = await readWorkbook(await requestBytes('/api/students-file'), 'STUDENT_BAD_EXCEL');
    const { studentSheet, studentSheetFallback, hiddenSheet, hiddenMissing } = resolveSheets(sheets);
    const analysis = analyzeStudentRows(studentSheet ? studentSheet.data : []);
    if (analysis.students.length === 0) throw fail('NO_STUDENTS');
    return {
        students: analysis.students,
        hiddenRules: rowsToHiddenRules(hiddenSheet ? hiddenSheet.data : null),
        warnings: buildStudentWarnings({
            analysis,
            studentSheetName: studentSheet?.sheet ?? '',
            studentSheetFallback,
            hiddenMissing,
        }),
    };
}

// 기록 파일의 전체 탭. 파일이 없으면 빈 배열.
async function readRecordsWorkbook() {
    try {
        return await readWorkbook(await requestBytes('/api/records-file'), 'RECORDS_BAD_EXCEL');
    } catch (err) {
        if (err instanceof ApiError && err.code === 'NOT_FOUND') return [];
        throw err;
    }
}

export const api = {
    getSettings() {
        return {};
    },

    // 로컬판은 설정이 없으므로 항상 true. 엑셀 파일 문제는 불러오기 오류 안내가 알려 준다.
    isConfigured() {
        return true;
    },

    // 서버 상태(파일 이름·기록 파일 존재 여부)
    async getStatus() {
        const data = await requestJson('/api/status');
        return {
            version: String(data?.version ?? ''),
            studentFile: data?.studentFile ? String(data.studentFile) : null,
            recordsFile: String(data?.recordsFile || RECORDS_FILE_NAME),
            recordsExists: data?.recordsExists === true,
        };
    },

    // 학생 파일이 있고 실제로 읽히는지까지 확인한다.
    async ping() {
        const status = await api.getStatus();
        if (!status.studentFile) throw fail('NO_EXCEL');
        const data = await loadStudentData();
        return {
            version: status.version,
            studentCount: data.students.length,
            sheetName: status.studentFile,
        };
    },

    async getAllData() {
        return loadStudentData();
    },

    // assignments: { seatId: Student }, fixedSeats: { seatId: true }
    async saveToSheet(assignments, fixedSeats = {}) {
        const seatNumber = (id) => parseInt(String(id).replace('seat-', ''), 10) || 0;
        const list = Object.entries(assignments || {})
            .map(([seatId, student]) => ({
                seatId,
                studentName: student.name,
                studentId: student.id,
                gender: student.gender,
                isFixed: !!fixedSeats?.[seatId],
            }))
            .sort((a, b) => seatNumber(a.seatId) - seatNumber(b.seatId));
        const rows = historyObjectsToRows(list); // 검증 실패 시 BAD_REQUEST

        // 기존 탭을 모두 읽어 보존하고, 새 탭을 맨 끝에 붙여 전체를 다시 쓴다.
        const existing = await readRecordsWorkbook();
        const sheetName = buildHistorySheetName(new Date(), existing.map((s) => s.sheet));
        const sheetsToWrite = [
            ...existing.map((s) => ({
                sheet: s.sheet,
                data: (s.data || []).map((row) => (row || []).map(toWritableCell)),
            })),
            {
                sheet: sheetName,
                data: rows.map((row, r) => row.map((v) => (r === 0
                    ? { value: v, type: String, fontWeight: 'bold' }
                    : { value: v, type: String }))),
            },
        ];
        const buffer = await writeExcelFile(sheetsToWrite).toArrayBuffer();
        await requestJson('/api/records-file', { method: 'PUT', body: buffer, timeout: SAVE_TIMEOUT_MS });
        return { sheetName };
    },

    async listHistory() {
        const sheets = await readRecordsWorkbook();
        return filterHistoryNames(sheets.map((s) => s.sheet));
    },

    async loadHistory(sheetName) {
        const name = String(sheetName ?? '');
        if (!name) throw new ApiError('BAD_REQUEST', MESSAGES.BAD_REQUEST);
        const sheets = await readRecordsWorkbook();
        const found = findSheet(sheets, name);
        if (!found || !filterHistoryNames([name]).length) throw fail('NOT_FOUND');
        return historyRowsToObjects(found.data);
    },

    // 로컬판은 저장된 설정이 없다. 기기에 남은 배치 기록은 설정 창에서 store가 지운다.
    clearSettings() {},
};
