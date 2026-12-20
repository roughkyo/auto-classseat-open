import { describe, it, expect } from 'vitest';
import readExcelFile from 'read-excel-file/node';
import writeExcelFile from 'write-excel-file/node';
import {
    cellText, pickStudentSheet, findSheet, rowsToStudents, rowsToHiddenRules, baseHistorySheetName,
    uniqueSheetName, buildHistorySheetName, sanitizeSheetName, validateAssignments, historyObjectsToRows,
    historyRowsToObjects, filterHistoryNames, toWritableCell, HISTORY_HEADERS,
    analyzeStudentRows, detectHeaderRow, resolveSheets, buildStudentWarnings,
} from '../src/platform/local/excelData.js';

const HEADER = ['번호', '학번', '이름', '성별', '특이사항', '비고'];

describe('cellText', () => {
    it('숫자·공백·빈 값을 문자열로 바꾼다', () => {
        expect(cellText(1001)).toBe('1001');
        expect(cellText('  가나  ')).toBe('가나');
        expect(cellText(null)).toBe('');
        expect(cellText(undefined)).toBe('');
    });
});

describe('cellText 확장', () => {
    it('Date는 로컬 yyyy-mm-dd, 불리언은 TRUE/FALSE, 큰 수는 지수 없이', () => {
        expect(cellText(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
        expect(cellText(new Date('x'))).toBe('');
        expect(cellText(true)).toBe('TRUE');
        expect(cellText(false)).toBe('FALSE');
        expect(cellText(1e21)).toBe('1000000000000000000000');
        expect(cellText(0)).toBe('0');
    });
});

describe('analyzeStudentRows', () => {
    it('앞쪽 빈 줄이 있어도 머리글 행을 찾는다', () => {
        const rows = [[], ['제목'], HEADER, [1, 1001, '가'], [2, 1002, '나']];
        expect(detectHeaderRow(rows)).toBe(2);
        const r = analyzeStudentRows(rows);
        expect(r.headerRow).toBe(2);
        expect(r.students.map((s) => s.id)).toEqual(['1001', '1002']);
    });
    it('머리글이 2행이면 1행은 읽지 않는다', () => {
        const r = analyzeStudentRows([['학생 명단'], HEADER, [1, 1, '가']]);
        expect(r.headerRow).toBe(1);
        expect(r.students).toHaveLength(1);
    });
    it('머리글을 못 찾으면 0행을 머리글로 본다', () => {
        expect(detectHeaderRow([['a'], ['b']])).toBe(0);
        expect(detectHeaderRow(null)).toBe(0);
    });
    it('학번이 빈 줄은 엑셀 행 번호로 알리고 완전히 빈 줄은 무시한다', () => {
        const r = analyzeStudentRows([HEADER, [1, 1, '가'], [2, '', '이름만'], [], [4, null, '', '', ''], [5, '', '또'], [6, 6, '여섯']]);
        expect(r.skippedRows).toEqual([3, 6]);
        expect(r.students.map((s) => s.id)).toEqual(['1', '6']);
    });
    it('학번이 같으면 첫 학생만 남기고 보고한다', () => {
        const r = analyzeStudentRows([HEADER, [1, 1001, '가'], [2, 1001, '나'], [3, '1001', '다'], [4, 2, '라']]);
        expect(r.students.map((s) => s.name)).toEqual(['가', '라']);
        expect(r.duplicateIds).toEqual(['1001']);
    });
    it('날짜 학번은 로컬 날짜 문자열로 바꾸고 개수를 센다', () => {
        const r = analyzeStudentRows([HEADER, [1, new Date(2026, 2, 4), '가']]);
        expect(r.students[0].id).toBe('2026-03-04');
        expect(r.dateIdCount).toBe(1);
    });
});

describe('resolveSheets', () => {
    const mk = (...names) => names.map((n) => ({ sheet: n, data: [[n]] }));
    it('공백·대소문자 변형도 학생 탭으로 찾는다', () => {
        ['학생명렬', '학생 명렬 ', ' 학생  명렬', '학생명렬 '].forEach((n) => {
            const r = resolveSheets(mk('x', n));
            expect(r.studentSheet.sheet).toBe(n);
            expect(r.studentSheetFallback).toBe(false);
        });
    });
    it('hidden은 대소문자·공백 무시, 없으면 hiddenMissing', () => {
        expect(resolveSheets(mk('학생명렬', ' Hidden ')).hiddenSheet.sheet).toBe(' Hidden ');
        expect(resolveSheets(mk('학생명렬', ' Hidden ')).hiddenMissing).toBe(false);
        expect(resolveSheets(mk('학생명렬')).hiddenMissing).toBe(true);
    });
    it('학생 탭이 없으면 hidden이 아닌 첫 탭을 쓰고 fallback으로 알린다', () => {
        const r = resolveSheets(mk('hidden', '시트1', '시트2'));
        expect(r.studentSheet.sheet).toBe('시트1');
        expect(r.studentSheetFallback).toBe(true);
    });
    it('hidden 탭만 있으면 학생 탭은 null', () => {
        expect(resolveSheets(mk('hidden')).studentSheet).toBeNull();
        expect(resolveSheets([]).studentSheet).toBeNull();
    });
    it('findSheet는 이름의 공백·대소문자를 무시한다', () => {
        expect(findSheet(mk('Hidden '), 'hidden').sheet).toBe('Hidden ');
    });
});

describe('buildStudentWarnings', () => {
    it('문제가 없으면 빈 목록', () => {
        const analysis = analyzeStudentRows([HEADER, [1, 1, '가']]);
        expect(buildStudentWarnings({ analysis, studentSheetName: '학생명렬', studentSheetFallback: false, hiddenMissing: false })).toEqual([]);
    });
    it('건너뛴 행·중복·날짜·fallback·hidden 없음을 한국어로 알린다', () => {
        const analysis = analyzeStudentRows([HEADER, [1, 1, '가'], [2, '', '나'], [3, 1, '다'], [4, new Date(2026, 0, 1), '라']]);
        const w = buildStudentWarnings({ analysis, studentSheetName: '시트1', studentSheetFallback: true, hiddenMissing: true });
        expect(w[0]).toContain("'학생명렬' 탭을 찾지 못해 첫 번째 탭(시트1)");
        expect(w.some((m) => m.includes('1개 행을 건너뛰었어요: 3행'))).toBe(true);
        expect(w.some((m) => m.includes('학번이 같은 학생이 있어요: 1'))).toBe(true);
        expect(w.some((m) => m.includes('날짜'))).toBe(true);
        expect(w.at(-1)).toBe('hidden 탭이 없어서 특별 규칙 없이 배치해요');
    });
});

describe('pickStudentSheet', () => {
    const mk = (...names) => names.map((n) => ({ sheet: n, data: [[n]] }));
    it("'학생 명렬' → '학생명렬' → 첫 탭 순서로 고른다", () => {
        expect(pickStudentSheet(mk('x', '학생명렬', '학생 명렬')).sheet).toBe('학생 명렬');
        expect(pickStudentSheet(mk('x', '학생명렬')).sheet).toBe('학생명렬');
        expect(pickStudentSheet(mk('첫탭', 'hidden')).sheet).toBe('첫탭');
        expect(pickStudentSheet([])).toBeNull();
        expect(pickStudentSheet(null)).toBeNull();
    });
    it('findSheet는 없으면 null', () => {
        expect(findSheet(mk('a'), 'hidden')).toBeNull();
    });
});

describe('rowsToStudents', () => {
    it('B 학번이 빈 줄은 건너뛰고 숫자 학번은 문자열로 만든다', () => {
        const rows = [
            HEADER,
            [1, 1001, '가상이름1', '남', '맨앞', '비고1'],
            [2, '', '학번없음', '여', '', ''],
            [3, null, '학번없음2', '여', '', ''],
            [4, ' 1004 ', ' 가상이름4 ', '여자', null, undefined],
            [5, 0, '영번호', 'F'],
        ];
        const list = rowsToStudents(rows);
        expect(list.map((s) => s.id)).toEqual(['1001', '1004', '0']);
        expect(list[0]).toEqual({ id: '1001', name: '가상이름1', gender: '남', details: '맨앞', note: '비고1' });
        expect(list[1]).toEqual({ id: '1004', name: '가상이름4', gender: '여', details: '', note: '' });
        expect(list[2].gender).toBe('여');
    });
    it('머리글만 있거나 비어 있으면 빈 배열', () => {
        expect(rowsToStudents([HEADER])).toEqual([]);
        expect(rowsToStudents([])).toEqual([]);
        expect(rowsToStudents(null)).toEqual([]);
    });
    it('알 수 없는 성별은 빈 문자열, 중복 이름도 그대로 둔다', () => {
        const list = rowsToStudents([HEADER, [1, 1, '동명', '?'], [2, 2, '동명', '남']]);
        expect(list.map((s) => s.name)).toEqual(['동명', '동명']);
        expect(list[0].gender).toBe('');
    });
});

describe('rowsToHiddenRules', () => {
    it('A~E열을 2행부터 읽고 빈 칸은 건너뛴다', () => {
        const rules = rowsToHiddenRules([
            ['a', 'b', 'c', 'd', 'e'],
            ['가,나', '다,라', '마', '', ' 사 '],
            ['', '', '', '아', null],
            [],
        ]);
        expect(rules).toEqual({
            avoidPairs: ['가,나'],
            forcePairs: ['다,라'],
            noBackRow: ['마'],
            forceFrontRow: ['아'],
            forceFirstRow: ['사'],
        });
    });
    it('hidden 탭이 없으면(null) 빈 규칙', () => {
        expect(rowsToHiddenRules(null)).toEqual({
            avoidPairs: [], forcePairs: [], noBackRow: [], forceFrontRow: [], forceFirstRow: [],
        });
    });
});

describe('탭 이름', () => {
    const d = new Date(2026, 11, 20, 9, 5); // 2026-12-20 09:05 (로컬)
    it(':를 쓰지 않고 -를 쓴다', () => {
        expect(baseHistorySheetName(d)).toBe('12월달 배치결과 (12.20 09-05)');
        expect(baseHistorySheetName(d)).not.toContain(':');
    });
    it('한 자리 월은 M, 일·시·분은 두 자리', () => {
        expect(baseHistorySheetName(new Date(2026, 2, 3, 4, 7))).toBe('3월달 배치결과 (03.03 04-07)');
    });
    it('같은 이름이 있으면 (2), (3)을 붙인다', () => {
        const base = baseHistorySheetName(d);
        expect(buildHistorySheetName(d, [])).toBe(base);
        expect(buildHistorySheetName(d, [base])).toBe(`${base} (2)`);
        expect(buildHistorySheetName(d, [base, `${base} (2)`])).toBe(`${base} (3)`);
    });
    it('31자를 넘지 않고 접미사는 보존한다', () => {
        const long = 'ㄱ'.repeat(40);
        expect(uniqueSheetName(long, []).length).toBe(31);
        const second = uniqueSheetName(long, [uniqueSheetName(long, [])]);
        expect(second.length).toBeLessThanOrEqual(31);
        expect(second.endsWith(' (2)')).toBe(true);
        expect(buildHistorySheetName(d, []).length).toBeLessThanOrEqual(31);
    });
    it('엑셀 금지 문자를 치환한다', () => {
        expect(sanitizeSheetName('a:b/c?d')).toBe('a-b-c-d');
    });
});

describe('validateAssignments', () => {
    const ok = { seatId: 'seat-1', studentName: '가상이름', studentId: 1001, gender: '남자', isFixed: true };
    it('행을 만들고 성별·고정여부를 정규화한다', () => {
        expect(validateAssignments([ok, { ...ok, seatId: 'seat-2', isFixed: false, gender: '' }])).toEqual([
            ['seat-1', '가상이름', '1001', '남', '고정'],
            ['seat-2', '가상이름', '1001', '', '일반'],
        ]);
    });
    it('1~300행만 허용한다', () => {
        expect(() => validateAssignments([])).toThrow();
        expect(() => validateAssignments(null)).toThrow();
        expect(validateAssignments(Array(300).fill(ok))).toHaveLength(300);
        expect(() => validateAssignments(Array(301).fill(ok))).toThrow();
    });
    it('값이 100자를 넘거나 객체이면 BAD_REQUEST', () => {
        expect(validateAssignments([{ ...ok, studentName: 'ㄱ'.repeat(100) }])).toHaveLength(1);
        let err;
        try { validateAssignments([{ ...ok, studentName: 'ㄱ'.repeat(101) }]); } catch (e) { err = e; }
        expect(err.code).toBe('BAD_REQUEST');
        expect(() => validateAssignments([{ ...ok, seatId: { a: 1 } }])).toThrow();
        expect(() => validateAssignments([null])).toThrow();
    });
});

describe('기록 행 ↔ 객체', () => {
    it('저장 행 → 불러온 객체로 되돌아온다', () => {
        const list = [
            { seatId: 'seat-1', studentName: '가상1', studentId: '1001', gender: '남', isFixed: true },
            { seatId: 'seat-2', studentName: '가상2', studentId: '1002', gender: '여', isFixed: false },
        ];
        const rows = historyObjectsToRows(list);
        expect(rows[0]).toEqual(HISTORY_HEADERS);
        expect(historyRowsToObjects(rows)).toEqual(list);
    });
    it('좌석ID가 빈 행은 건너뛰고 숫자 셀도 문자열로 읽는다', () => {
        const objs = historyRowsToObjects([HISTORY_HEADERS, ['', 'x', '', '', ''], ['seat-3', '가상3', 1003, '여', '고정']]);
        expect(objs).toEqual([{ seatId: 'seat-3', studentName: '가상3', studentId: '1003', gender: '여', isFixed: true }]);
        expect(historyRowsToObjects(null)).toEqual([]);
    });
});

describe('filterHistoryNames', () => {
    it('배치결과가 든 탭만, 최근 추가 순(역순)으로', () => {
        expect(filterHistoryNames(['학생명렬', '1월달 배치결과 (a)', 'hidden', '2월달 배치결과 (b)'])).toEqual([
            '2월달 배치결과 (b)', '1월달 배치결과 (a)',
        ]);
    });
    it('최대 100개', () => {
        const names = Array.from({ length: 130 }, (_, i) => `배치결과 ${i}`);
        const out = filterHistoryNames(names);
        expect(out).toHaveLength(100);
        expect(out[0]).toBe('배치결과 129');
    });
    it('배열이 아니면 빈 배열', () => {
        expect(filterHistoryNames(null)).toEqual([]);
    });
});

describe('toWritableCell', () => {
    it('빈 값은 null, 나머지는 타입이 붙은 셀', () => {
        expect(toWritableCell('')).toBeNull();
        expect(toWritableCell(undefined)).toBeNull();
        expect(toWritableCell('a')).toEqual({ value: 'a', type: String });
        expect(toWritableCell(3)).toEqual({ value: 3, type: Number });
        expect(toWritableCell(true)).toEqual({ value: true, type: Boolean });
    });
});

describe('엑셀 파일 왕복(Node)', () => {
    it('기록 탭을 쓰고 읽으면 같은 값이 나온다', async () => {
        const list = [
            { seatId: 'seat-1', studentName: '가상1', studentId: '1001', gender: '남', isFixed: true },
            { seatId: 'seat-2', studentName: '가상2', studentId: '1002', gender: '여', isFixed: false },
        ];
        const name = buildHistorySheetName(new Date(2026, 11, 20, 9, 5), []);
        const sheets = [
            { sheet: '1월달 배치결과 (옛)', data: [['a', 'b'], [{ value: 7, type: Number }, null]] },
            { sheet: name, data: historyObjectsToRows(list).map((r) => r.map((v) => ({ value: v, type: String }))) },
        ];
        const buffer = await writeExcelFile(sheets).toBuffer();
        const read = await readExcelFile(buffer);
        expect(read.map((s) => s.sheet)).toEqual(['1월달 배치결과 (옛)', name]);
        expect(filterHistoryNames(read.map((s) => s.sheet))[0]).toBe(name);
        expect(historyRowsToObjects(read[1].data)).toEqual(list);
        expect(read[0].data[1][0]).toBe(7);
    });

    it('학생 파일: 숫자 학번·빈 학번 줄·hidden 탭', async () => {
        const buffer = await writeExcelFile([
            {
                sheet: '학생명렬',
                data: [
                    HEADER.map((v) => ({ value: v, type: String })),
                    [{ value: 1, type: Number }, { value: 1001, type: Number }, { value: '가상이름1', type: String }, { value: '남', type: String }, null, null],
                    [{ value: 2, type: Number }, null, { value: '빈학번', type: String }, null, null, null],
                ],
            },
            { sheet: 'hidden', data: [[{ value: 'A', type: String }], [{ value: '가,나', type: String }]] },
        ]).toBuffer();
        const sheets = await readExcelFile(buffer);
        const students = rowsToStudents(pickStudentSheet(sheets).data);
        expect(students).toHaveLength(1);
        expect(students[0].id).toBe('1001');
        expect(rowsToHiddenRules(findSheet(sheets, 'hidden').data).avoidPairs).toEqual(['가,나']);
    });
});
