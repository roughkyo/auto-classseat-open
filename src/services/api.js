// 교사 본인의 Apps Script 웹앱과 통신하는 서비스.
// 주소·토큰은 설정창에서 입력한 값만 쓴다(빌드 환경변수·기본 주소 없음).
import { normalizeStudent } from '../lib/noteParser';

export const SETTINGS_KEY = 'classseat_settings';

const API_URL_PATTERN = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}\/exec$/;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;
const TIMEOUT_MS = 20000;

const emptyRules = () => ({
    avoidPairs: [],
    forcePairs: [],
    noBackRow: [],
    forceFrontRow: [],
    forceFirstRow: [],
});

// 오류 코드 → 사용자에게 그대로 보여 줄 안내 문구
const MESSAGES = {
    NOT_CONFIGURED: '설정에서 웹앱 주소와 API 토큰을 입력하세요.',
    NETWORK: '서버에 연결하지 못했습니다. 인터넷 연결과 웹앱 주소를 확인하세요.',
    TIMEOUT: '응답이 너무 늦습니다. 잠시 후 다시 시도하세요.',
    BAD_RESPONSE: '서버 응답을 해석하지 못했습니다. 웹앱 주소와 배포 설정(액세스: 모든 사용자)을 확인하세요.',
    OUTDATED_BACKEND: 'Apps Script 코드가 옛 버전입니다. GAS 코드를 v3.1로 업데이트한 뒤 새로 배포하세요.',
    TOKEN_NOT_SET: "시트 메뉴 'ClassSeat > API 토큰 발급'을 실행하세요.",
    INVALID_TOKEN: '설정창의 API 토큰을 다시 붙여 넣으세요.',
    BAD_REQUEST: '요청 형식에 문제가 있습니다. 새로고침한 뒤 다시 시도하세요.',
    NOT_FOUND: '시트 탭 이름을 확인하세요. 해당 시트를 찾을 수 없습니다.',
    FORBIDDEN_SHEET: '허용하지 않는 시트입니다.',
    BUSY: '다른 저장이 진행 중입니다. 잠시 후 다시 시도하세요.',
    INTERNAL: 'Apps Script 실행 로그를 확인하세요.',
};

export class ApiError extends Error {
    constructor(code, message) {
        super(message || MESSAGES[code] || '알 수 없는 오류가 발생했습니다.');
        this.name = 'ApiError';
        this.code = code;
    }
}

export function validateApiUrl(url) {
    const value = String(url ?? '').trim();
    if (!value) return '웹앱 주소를 입력하세요.';
    if (!API_URL_PATTERN.test(value)) {
        return '웹앱 주소는 https://script.google.com/macros/s/…/exec 형식이어야 합니다.';
    }
    return null;
}

export function validateToken(token) {
    const value = String(token ?? '').trim();
    if (!value) return 'API 토큰을 입력하세요.';
    if (!TOKEN_PATTERN.test(value)) {
        return 'API 토큰은 영문·숫자·_·- 16~128자여야 합니다.';
    }
    return null;
}

function readSettings() {
    try {
        const raw = localStorage.getItem(SETTINGS_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
        return null;
    }
}

function isValidConfig(cfg) {
    return !!cfg && validateApiUrl(cfg.apiUrl) === null && validateToken(cfg.token) === null;
}

function seatNumber(seatId) {
    return parseInt(String(seatId).replace('seat-', ''), 10) || 0;
}

// 모든 요청의 단일 진입점. 설정이 없으면 fetch를 부르지 않는다.
async function request(action, payload = {}, override) {
    const cfg = override || readSettings();
    if (!isValidConfig(cfg)) throw new ApiError('NOT_CONFIGURED');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
        let res;
        try {
            // Content-Type을 지정하지 않는다(text/plain → CORS 사전 요청 없음)
            res = await fetch(String(cfg.apiUrl).trim(), {
                method: 'POST',
                body: JSON.stringify({ action, token: String(cfg.token).trim(), payload }),
                signal: controller.signal,
            });
        } catch (err) {
            if (err && err.name === 'AbortError') throw new ApiError('TIMEOUT');
            throw new ApiError('NETWORK');
        }
        if (!res.ok) throw new ApiError('NETWORK');

        let body;
        try {
            body = JSON.parse(await res.text());
        } catch (err) {
            if (err && err.name === 'AbortError') throw new ApiError('TIMEOUT');
            throw new ApiError('BAD_RESPONSE');
        }

        if (body === null || typeof body !== 'object') throw new ApiError('BAD_RESPONSE');
        if (!('ok' in body)) throw new ApiError('OUTDATED_BACKEND');
        if (body.ok !== true) {
            const code = body.error && typeof body.error.code === 'string' ? body.error.code : 'INTERNAL';
            const base = MESSAGES[code] || MESSAGES.INTERNAL;
            const detail = code === 'INTERNAL' && body.error && typeof body.error.message === 'string'
                ? ` (${body.error.message})`
                : '';
            throw new ApiError(code, base + detail);
        }
        return body.data;
    } finally {
        clearTimeout(timer);
    }
}

export const api = {
    getSettings() {
        return readSettings();
    },

    saveSettings({ apiUrl, token, sheetUrl } = {}) {
        const urlError = validateApiUrl(apiUrl);
        if (urlError) throw new ApiError('BAD_REQUEST', urlError);
        const tokenError = validateToken(token);
        if (tokenError) throw new ApiError('BAD_REQUEST', tokenError);

        const settings = {
            apiUrl: String(apiUrl).trim(),
            token: String(token).trim(),
            sheetUrl: String(sheetUrl ?? '').trim(),
            updatedAt: new Date().toISOString(),
        };
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
        return settings;
    },

    clearSettings() {
        try {
            localStorage.removeItem(SETTINGS_KEY);
        } catch {
            // 저장소를 쓸 수 없는 환경이면 무시
        }
    },

    isConfigured() {
        return isValidConfig(readSettings());
    },

    // override: 저장 전 연결 테스트용 { apiUrl, token }
    async ping(override) {
        const data = await request('ping', {}, override);
        return {
            version: String(data?.version ?? ''),
            studentCount: Number(data?.studentCount) || 0,
            sheetName: String(data?.sheetName ?? ''),
        };
    },

    async getAllData() {
        const data = await request('getAllData');
        const students = Array.isArray(data?.students) ? data.students.map(normalizeStudent) : [];
        return { students, hiddenRules: { ...emptyRules(), ...(data?.hiddenRules || {}) } };
    },

    // assignments: { seatId: Student }, fixedSeats: { seatId: true }
    async saveToSheet(assignments, fixedSeats = {}) {
        const rows = Object.entries(assignments || {})
            .map(([seatId, student]) => ({
                seatId,
                studentName: student.name,
                studentId: student.id,
                gender: student.gender,
                isFixed: !!fixedSeats?.[seatId],
            }))
            .sort((a, b) => seatNumber(a.seatId) - seatNumber(b.seatId));
        const data = await request('saveToSheet', { assignments: rows });
        return { sheetName: String(data?.sheetName ?? '') };
    },

    async listHistory() {
        const data = await request('listHistory');
        return Array.isArray(data) ? data : [];
    },

    async loadHistory(sheetName) {
        const data = await request('loadHistory', { sheetName });
        return Array.isArray(data) ? data : [];
    },
};
