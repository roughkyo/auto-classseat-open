import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { api, ApiError, SETTINGS_KEY, validateApiUrl, validateToken } from '../src/services/api';

const URL_OK = 'https://script.google.com/macros/s/AKfycbTESTTESTTESTTESTTEST/exec';
const TOKEN_OK = 'abcdefghijklmnop0123456789_-ABCD';

function makeStorage() {
    const map = new Map();
    return {
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => map.set(k, String(v)),
        removeItem: (k) => map.delete(k),
        clear: () => map.clear(),
    };
}

function jsonResponse(body, init = {}) {
    const text = typeof body === 'string' ? body : JSON.stringify(body);
    return { ok: init.ok ?? true, status: init.status ?? 200, text: async () => text };
}

function configure() {
    api.saveSettings({ apiUrl: URL_OK, token: TOKEN_OK });
}

beforeEach(() => {
    vi.stubGlobal('localStorage', makeStorage());
    vi.stubGlobal('fetch', vi.fn());
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

describe('validateApiUrl / validateToken', () => {
    it('정상 주소는 통과한다', () => {
        expect(validateApiUrl(URL_OK)).toBeNull();
    });

    it.each([
        '',
        'http://script.google.com/macros/s/AKfycbTESTTESTTESTTESTTEST/exec',
        'https://example.com/macros/s/AKfycbTESTTESTTESTTESTTEST/exec',
        'https://script.google.com/macros/s/short/exec',
        'https://script.google.com/macros/s/AKfycbTESTTESTTESTTESTTEST/dev',
        'https://script.google.com/macros/s/AKfycbTESTTESTTESTTESTTEST/exec?x=1',
    ])('잘못된 주소는 문구를 돌려준다: %s', (url) => {
        expect(typeof validateApiUrl(url)).toBe('string');
    });

    it('토큰은 16~128자 영문·숫자·_·-만 허용한다', () => {
        expect(validateToken(TOKEN_OK)).toBeNull();
        expect(validateToken('a'.repeat(128))).toBeNull();
        expect(validateToken('a'.repeat(15))).not.toBeNull();
        expect(validateToken('a'.repeat(129))).not.toBeNull();
        expect(validateToken('abcdefghijklmnop!@#$')).not.toBeNull();
        expect(validateToken('')).not.toBeNull();
    });
});

describe('설정 저장', () => {
    it('검증에 실패하면 BAD_REQUEST를 던지고 저장하지 않는다', () => {
        expect(() => api.saveSettings({ apiUrl: 'https://evil.example/exec', token: TOKEN_OK })).toThrow(ApiError);
        expect(() => api.saveSettings({ apiUrl: URL_OK, token: 'short' })).toThrow(ApiError);
        expect(localStorage.getItem(SETTINGS_KEY)).toBeNull();
        expect(api.isConfigured()).toBe(false);
    });

    it('정상 값은 저장되고 isConfigured가 true가 된다', () => {
        const saved = api.saveSettings({ apiUrl: URL_OK, token: TOKEN_OK, sheetUrl: 'https://docs.google.com/spreadsheets/d/x' });
        expect(saved.apiUrl).toBe(URL_OK);
        expect(typeof saved.updatedAt).toBe('string');
        expect(api.getSettings().token).toBe(TOKEN_OK);
        expect(api.isConfigured()).toBe(true);
        api.clearSettings();
        expect(api.getSettings()).toBeNull();
    });

    it('저장값이 깨져 있으면 getSettings는 null이다', () => {
        localStorage.setItem(SETTINGS_KEY, '{not json');
        expect(api.getSettings()).toBeNull();
    });
});

describe('미설정', () => {
    it('모든 호출이 fetch 없이 NOT_CONFIGURED를 던진다', async () => {
        const calls = [
            () => api.ping(),
            () => api.getAllData(),
            () => api.saveToSheet({}),
            () => api.listHistory(),
            () => api.loadHistory('1월달 배치결과'),
        ];
        for (const call of calls) {
            await expect(call()).rejects.toMatchObject({ code: 'NOT_CONFIGURED' });
        }
        expect(fetch).not.toHaveBeenCalled();
    });

    it('설정값이 검증을 통과하지 못하면 미설정으로 본다', async () => {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify({ apiUrl: 'https://evil.example/exec', token: TOKEN_OK }));
        await expect(api.ping()).rejects.toMatchObject({ code: 'NOT_CONFIGURED' });
        expect(fetch).not.toHaveBeenCalled();
    });
});

describe('요청 형식', () => {
    it('POST, JSON 본문, Content-Type·no-cors 없음', async () => {
        configure();
        fetch.mockResolvedValue(jsonResponse({ ok: true, data: { version: '3.1', studentCount: 2, sheetName: '시트' } }));
        const result = await api.ping();
        expect(result).toEqual({ version: '3.1', studentCount: 2, sheetName: '시트' });

        const [url, init] = fetch.mock.calls[0];
        expect(url).toBe(URL_OK);
        expect(init.method).toBe('POST');
        expect(init.headers).toBeUndefined();
        expect(init.mode).toBeUndefined();
        expect(init.signal).toBeDefined();
        expect(JSON.parse(init.body)).toEqual({ action: 'ping', token: TOKEN_OK, payload: {} });
    });

    it('ping(override)은 저장된 설정 없이도 override로 호출한다', async () => {
        fetch.mockResolvedValue(jsonResponse({ ok: true, data: { version: '3.1', studentCount: 0, sheetName: 'a' } }));
        await api.ping({ apiUrl: URL_OK, token: TOKEN_OK });
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(JSON.parse(fetch.mock.calls[0][1].body).token).toBe(TOKEN_OK);
    });

    it('override가 검증을 통과하지 못하면 fetch하지 않는다', async () => {
        await expect(api.ping({ apiUrl: 'x', token: 'y' })).rejects.toMatchObject({ code: 'NOT_CONFIGURED' });
        expect(fetch).not.toHaveBeenCalled();
    });
});

describe('응답 → 오류 코드 매핑', () => {
    beforeEach(configure);

    it('getAllData는 학생을 정규화하고 빠진 규칙은 빈 배열로 채운다', async () => {
        fetch.mockResolvedValue(
            jsonResponse({
                ok: true,
                data: {
                    students: [{ id: 3, name: ' 홍길동 ', gender: '남자', details: '안경', note: '' }],
                    hiddenRules: { avoidPairs: ['가,나'] },
                },
            }),
        );
        const { students, hiddenRules } = await api.getAllData();
        expect(students[0]).toMatchObject({ id: '3', name: '홍길동', gender: '남' });
        expect(hiddenRules.avoidPairs).toEqual(['가,나']);
        expect(hiddenRules.forceFirstRow).toEqual([]);
    });

    it('서버 오류 코드를 그대로 ApiError로 던진다', async () => {
        fetch.mockResolvedValue(jsonResponse({ ok: false, error: { code: 'INVALID_TOKEN', message: 'x' } }));
        const err = await api.getAllData().catch((e) => e);
        expect(err).toBeInstanceOf(ApiError);
        expect(err.code).toBe('INVALID_TOKEN');
        expect(err.message).toContain('토큰');
    });

    it('ok 필드가 없으면 OUTDATED_BACKEND', async () => {
        fetch.mockResolvedValue(jsonResponse({ status: 'error', message: 'Unknown action' }));
        await expect(api.ping()).rejects.toMatchObject({ code: 'OUTDATED_BACKEND' });
    });

    it('JSON이 아닌 응답은 BAD_RESPONSE', async () => {
        fetch.mockResolvedValue(jsonResponse('<html>로그인</html>'));
        await expect(api.ping()).rejects.toMatchObject({ code: 'BAD_RESPONSE' });
    });

    it('HTTP 오류와 fetch 실패는 NETWORK', async () => {
        fetch.mockResolvedValueOnce(jsonResponse({}, { ok: false, status: 500 }));
        await expect(api.ping()).rejects.toMatchObject({ code: 'NETWORK' });
        fetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
        await expect(api.ping()).rejects.toMatchObject({ code: 'NETWORK' });
    });

    it('20초 안에 응답이 없으면 TIMEOUT', async () => {
        vi.useFakeTimers();
        fetch.mockImplementation(
            (url, init) =>
                new Promise((resolve, reject) => {
                    init.signal.addEventListener('abort', () => {
                        const e = new Error('aborted');
                        e.name = 'AbortError';
                        reject(e);
                    });
                }),
        );
        const pending = api.ping().catch((e) => e);
        await vi.advanceTimersByTimeAsync(20000);
        const err = await pending;
        expect(err).toBeInstanceOf(ApiError);
        expect(err.code).toBe('TIMEOUT');
    });
});

describe('saveToSheet', () => {
    beforeEach(configure);

    it('좌석 번호순으로 정렬하고 isFixed를 반영한다', async () => {
        fetch.mockResolvedValue(jsonResponse({ ok: true, data: { sheetName: '12월달 배치결과 (12.20 09:00)' } }));
        const assignments = {
            'seat-10': { id: '10', name: '다', gender: '여' },
            'seat-2': { id: '2', name: '나', gender: '남' },
            'seat-1': { id: '1', name: '가', gender: '남' },
        };
        const result = await api.saveToSheet(assignments, { 'seat-2': true });
        expect(result.sheetName).toBe('12월달 배치결과 (12.20 09:00)');

        const body = JSON.parse(fetch.mock.calls[0][1].body);
        expect(body.action).toBe('saveToSheet');
        expect(body.payload.assignments.map((r) => r.seatId)).toEqual(['seat-1', 'seat-2', 'seat-10']);
        expect(body.payload.assignments.map((r) => r.isFixed)).toEqual([false, true, false]);
        expect(body.payload.assignments[0]).toEqual({
            seatId: 'seat-1',
            studentName: '가',
            studentId: '1',
            gender: '남',
            isFixed: false,
        });
    });

    it('listHistory·loadHistory는 배열을 돌려준다', async () => {
        fetch.mockResolvedValueOnce(jsonResponse({ ok: true, data: ['1월달 배치결과 (01.02 10:00)'] }));
        await expect(api.listHistory()).resolves.toEqual(['1월달 배치결과 (01.02 10:00)']);
        fetch.mockResolvedValueOnce(jsonResponse({ ok: true, data: [{ seatId: 'seat-1' }] }));
        await expect(api.loadHistory('x 배치결과')).resolves.toEqual([{ seatId: 'seat-1' }]);
        expect(JSON.parse(fetch.mock.calls[1][1].body).payload).toEqual({ sheetName: 'x 배치결과' });
    });
});
