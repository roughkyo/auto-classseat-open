import { describe, it, expect } from 'vitest';
import {
    normalizeGender,
    normalizeStudent,
    parsePair,
    classifyNote,
    buildRules,
    summarizeNoteRules,
} from '../src/lib/noteParser.js';

describe('normalizeGender', () => {
    it('남녀 표기를 통일한다', () => {
        ['남', '남자', 'M', 'm', 'male', 'boy'].forEach((v) => expect(normalizeGender(v)).toBe('남'));
        ['여', '여자', 'F', 'female', 'girl'].forEach((v) => expect(normalizeGender(v)).toBe('여'));
        expect(normalizeGender('')).toBe('');
        expect(normalizeGender('기타')).toBe('');
        expect(normalizeGender(undefined)).toBe('');
    });
});

describe('normalizeStudent', () => {
    it('id를 문자열로, 나머지는 기본값으로 채운다', () => {
        expect(normalizeStudent({ id: 3, name: ' 가나 ', gender: 'M' })).toEqual({
            id: '3', name: '가나', gender: '남', details: '', note: '',
        });
        expect(normalizeStudent(null).name).toBe('');
    });
});

describe('parsePair', () => {
    it('여러 구분자를 받는다', () => {
        ['가나,다라', '가나/다라', '가나·다라', '가나 다라', '가나;다라', '가나\n다라'].forEach((t) => {
            expect(parsePair(t)).toEqual(['가나', '다라']);
        });
    });
    it('두 명 미만이면 null', () => {
        expect(parsePair('가나')).toBeNull();
        expect(parsePair('')).toBeNull();
    });
});

describe('classifyNote 키워드', () => {
    const cases = [
        ['맨앞', { first: true, front: false }],
        ['맨 앞에 앉고 싶어요', { first: true, front: false }],
        ['첫줄', { first: true }],
        ['첫 줄 희망', { first: true }],
        ['1줄', { first: true }],
        ['11줄', { first: false }],
        ['시력 나쁨', { first: false, front: true }],
        ['안경', { front: true }],
        ['2줄', { front: true, first: false }],
        ['한두줄', { front: true }],
        ['앞자리 희망', { front: true }],
        ['앞 제외', { front: false }],
        ['앞자리 불가', { front: false }],
        ['뒷자리 제외', { noBack: true, preferBack: false }],
        ['뒤 금지', { noBack: true }],
        ['뒷줄 안돼', { noBack: true }],
        ['뒤 X', { noBack: true }],
        ['키큼', { preferBack: true, noBack: false }],
        ['키가 큼', { preferBack: true }],
        ['뒷자리 희망', { preferBack: true, noBack: false }],
        ['뒤 선호', { preferBack: true }],
        ['', { first: false, front: false, noBack: false, preferBack: false, partner: null }],
    ];
    cases.forEach(([text, expected]) => {
        it(`"${text}"`, () => {
            expect(classifyNote(text)).toMatchObject(expected);
        });
    });

    it('희망 짝을 뽑는다', () => {
        expect(classifyNote('다라와 짝').partner).toBe('다라');
        expect(classifyNote('다라과 짝 희망').partner).toBe('다라');
        expect(classifyNote('홍길동이랑 짝').partner).toBe('홍길동');
        expect(classifyNote('홍길동랑 짝').partner).toBe('홍길동');
        expect(classifyNote('짝 없음').partner).toBeNull();
    });
});

describe('buildRules', () => {
    const students = [
        { id: '1', name: '가나', details: '맨앞' },
        { id: '2', name: '다라', details: '시력, 다마와 짝' },
        { id: '3', name: '다마', details: '다라와 짝' },
        { id: '4', name: '바사', details: '키큼' },
        { id: '5', name: '아자', details: '뒷자리 제외' },
    ];

    it('특이사항과 hidden 규칙을 합치고 중복을 없앤다', () => {
        const r = buildRules(students, {
            avoidPairs: ['가나,아자', '아자,가나'],
            forcePairs: ['다라,다마'],
            noBackRow: ['아자'],
            forceFrontRow: ['가나'],
            forceFirstRow: [' 가나 '],
        });
        expect(r.avoidPairs).toHaveLength(1);
        expect(r.forcePairs).toEqual([['다라', '다마']]);
        expect(r.noBackRow).toEqual(['아자']);
        expect(r.forceFirstRow).toEqual(['가나']);
        expect(r.forceFrontRow).toEqual(['다라']); // 가나는 first가 우선
        expect(r.preferBackRow).toEqual(['바사']);
    });

    it('hiddenRules가 없어도 빈 배열', () => {
        const r = buildRules([], undefined);
        // 정리된 규칙 목록(items)·충돌·경고 필드가 추가됐다(우선순위 명세 §5)
        expect(r).toEqual({
            avoidPairs: [], forcePairs: [], noBackRow: [],
            forceFrontRow: [], forceFirstRow: [], preferBackRow: [],
            items: [], conflicts: [], warnings: [],
        });
    });
});

describe('summarizeNoteRules', () => {
    it('특이사항만 5분류로 요약한다', () => {
        const s = summarizeNoteRules([
            { name: '가나', details: '맨앞' },
            { name: '다라', details: '시력' },
            { name: '마바', details: '키큼' },
            { name: '사아', details: '뒷줄 제외' },
            { name: '자차', details: '카타와 짝' },
        ]);
        expect(s).toEqual({
            first: ['가나'], front: ['다라'], preferBack: ['마바'], noBack: ['사아'], pairs: ['자차·카타'],
        });
    });

    it('앞줄 요청과 키큼이 함께 있으면 요약에도 앞줄만 남긴다(배치 규칙과 같게)', () => {
        const s = summarizeNoteRules([
            { name: '가나', details: '맨앞, 키큼' },
            { name: '다라', details: '시력, 뒷자리 희망' },
        ]);
        expect(s.first).toEqual(['가나']);
        expect(s.front).toEqual(['다라']);
        expect(s.preferBack).toEqual([]);
    });
});
