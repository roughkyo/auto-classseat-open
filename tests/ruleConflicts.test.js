import { describe, it, expect } from 'vitest';
import { buildRules, splitNames } from '../src/lib/noteParser.js';
import {
    solveArrangement, buildGeometry, compareScore, weightedScore, scoreArrangement,
} from '../src/lib/seatSolver.js';
import { checkArrangement } from './helpers/referenceChecker.js';

// ── 공통 도구 ──────────────────────────────────────────────
function mulberry32(a) {
    return function () {
        let t = (a += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** 가로 160·세로 120 간격 격자(앱의 기본 배치와 같다). 같은 줄 이웃은 모두 '짝'이 된다. */
function makeSeats(cols, rows) {
    const seats = [];
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const num = r * cols + c + 1;
            seats.push({ id: `seat-${num}`, num, x: 50 + c * 160, y: 100 + r * 120 });
        }
    }
    return seats;
}

const NAMES = ['가온', '나래', '다온', '라온', '마루', '바다', '사랑', '아름', '자람', '차오', '하늘', '새봄',
    '누리', '도담', '미르', '보람', '소담', '여울', '이든', '진솔'];
const mk = (n, genderFn = (i) => (i % 2 === 0 ? '남' : '여')) => Array.from({ length: n }, (_, i) => ({
    id: String(i + 1), name: NAMES[i], gender: genderFn(i), details: '', note: '',
}));
const withDetails = (students, map) => students.map((s) => ({ ...s, details: map[s.name] || '' }));

const seatOf = (a, name) => Object.keys(a).find((sid) => a[sid].name === name);
const solve = (extra) => solveArrangement({ maxAttempts: 300, rng: mulberry32(7), ...extra });
const types = (list) => list.map((u) => u.type);

// ── §4 hidden 칸 해석 ─────────────────────────────────────
describe('hidden 칸 해석 (§4)', () => {
    const roster = mk(8);

    it('splitNames: 쉼표·가운뎃점·슬래시·세미콜론·줄바꿈·공백을 모두 구분자로 쓴다', () => {
        [',', '·', '/', ';', '\n', ' ', ' , ', '\r\n', ';\n'].forEach((d) => {
            expect(splitNames(`가온${d}나래`)).toEqual(['가온', '나래']);
        });
        expect(splitNames('  가온  ')).toEqual(['가온']);
        expect(splitNames('')).toEqual([]);
        expect(splitNames(['가온,나래', '다온'])).toEqual(['가온', '나래', '다온']);
    });

    it('뒷줄 금지·1~2줄·맨 앞줄 칸에 여러 명을 적으면 각자 규칙이 된다', () => {
        const r = buildRules(roster, {
            noBackRow: ['가온, 나래'], forceFrontRow: ['다온/라온'], forceFirstRow: ['마루;바다\n사랑'],
        });
        expect(r.noBackRow).toEqual(['가온', '나래']);
        expect(r.forceFrontRow).toEqual(['다온', '라온']);
        expect(r.forceFirstRow).toEqual(['마루', '바다', '사랑']);
        expect(r.items.every((it) => it.source === 'hidden' && it.tier === 2)).toBe(true);
        expect(r.warnings).toEqual([]);
    });

    it('짝 금지 칸에 3명 이상이면 모든 두 명 조합이 짝 금지다', () => {
        const r = buildRules(roster, { avoidPairs: ['가온, 나래, 다온'] });
        expect(r.avoidPairs).toEqual([['가온', '나래'], ['가온', '다온'], ['나래', '다온']]);
        expect(r.items.every((it) => it.tier === 1)).toBe(true);
    });

    it('짝 희망 칸에 3명 이상이면 이어지는 두 명씩 + 경고', () => {
        const r = buildRules(roster, { forcePairs: ['가온·나래·다온'] });
        expect(r.forcePairs).toEqual([['가온', '나래'], ['나래', '다온']]);
        expect(r.warnings.some((w) => w.includes('3명 이상') && w.includes('모두가 짝이 될 수 없어요'))).toBe(true);
    });

    it('두 명 짝 칸은 경고 없이 한 쌍', () => {
        const r = buildRules(roster, { avoidPairs: ['가온/나래'], forcePairs: ['다온;라온'] });
        expect(r.avoidPairs).toEqual([['가온', '나래']]);
        expect(r.forcePairs).toEqual([['다온', '라온']]);
        expect(r.warnings).toEqual([]);
    });

    it('예전 모양(이름 쌍 배열)도 받는다', () => {
        const r = buildRules(roster, { avoidPairs: [['가온', '나래']], forcePairs: [['다온', '라온']] });
        expect(r.avoidPairs).toEqual([['가온', '나래']]);
        expect(r.forcePairs).toEqual([['다온', '라온']]);
    });

    it('특이사항에서 온 규칙은 T3, hidden은 T1/T2로 표시된다', () => {
        const students = withDetails(roster, { 가온: '맨앞', 나래: '시력', 다온: '뒷자리 제외', 라온: '키큼', 마루: '바다와 짝' });
        const r = buildRules(students, { avoidPairs: ['사랑,아름'] });
        const by = (type, name) => r.items.find((it) => it.type === type && it.names[0] === name);
        expect(by('AVOID_PAIR', '사랑')).toMatchObject({ tier: 1, source: 'hidden' });
        expect(by('FORCE_FIRST', '가온')).toMatchObject({ tier: 3, source: 'note' });
        expect(by('FORCE_FRONT', '나래')).toMatchObject({ tier: 3, source: 'note' });
        expect(by('NO_BACK', '다온')).toMatchObject({ tier: 3, source: 'note' });
        expect(by('PREFER_BACK', '라온')).toMatchObject({ tier: 3, source: 'note' });
        expect(by('FORCE_PAIR', '마루')).toMatchObject({ tier: 3, source: 'note' });
    });
});

// ── §3 충돌 해결 11가지 ───────────────────────────────────
describe('충돌 해결 (§3)', () => {
    const roster = mk(8);

    it('1. 같은 요청이 hidden과 특이사항에 모두 있으면 hidden 하나만 남는다', () => {
        const students = withDetails(roster, { 가온: '맨앞', 나래: '다온과 짝' });
        const r = buildRules(students, { forceFirstRow: ['가온'], forcePairs: ['다온,나래'] });
        const first = r.items.filter((it) => it.type === 'FORCE_FIRST');
        const pairs = r.items.filter((it) => it.type === 'FORCE_PAIR');
        expect(first).toHaveLength(1);
        expect(first[0]).toMatchObject({ source: 'hidden', tier: 2 });
        expect(pairs).toHaveLength(1);
        expect(pairs[0]).toMatchObject({ source: 'hidden', tier: 2 });
        // 점수에도 한 번만 반영된다
        const seats = makeSeats(4, 3);
        const assignments = {};
        roster.forEach((s, i) => { assignments[`seat-${i + 5}`] = s; }); // 가온은 2줄
        const sc = scoreArrangement(assignments, { seats, rules: r });
        expect(types(sc.unmet).filter((t) => t === 'FORCE_FIRST')).toHaveLength(1);
    });

    it('2. 짝 금지와 짝 희망이 같은 두 학생이면 짝 금지가 이기고 짝 희망은 제거된다', () => {
        const students = withDetails(roster, { 다온: '라온과 짝' });
        const r = buildRules(students, { avoidPairs: ['가온,나래', '라온,다온'], forcePairs: ['나래,가온'] });
        expect(r.forcePairs).toEqual([]);
        expect(r.avoidPairs).toHaveLength(2);
        expect(r.conflicts).toHaveLength(2);
        expect(r.conflicts[0].kept).toContain('짝 금지');
        expect(r.conflicts[0].dropped).toContain('짝 희망');
        expect(r.conflicts[0].reason).toContain('짝 금지');
        // 풀이: 둘은 떨어져 앉는다
        const seats = makeSeats(4, 3);
        const geo = buildGeometry(seats);
        const res = solve({ students: roster, seats, rules: r });
        expect(geo.adjacent[seatOf(res.assignments, '가온')].has(seatOf(res.assignments, '나래'))).toBe(false);
        expect(res.conflicts).toEqual(r.conflicts);
    });

    it('3. 맨 앞줄과 1~2줄이 함께 있으면 맨 앞줄만 남는다(단계는 더 높은 쪽)', () => {
        const a = buildRules(roster, { forceFirstRow: ['가온'], forceFrontRow: ['가온', '나래'] });
        expect(a.forceFirstRow).toEqual(['가온']);
        expect(a.forceFrontRow).toEqual(['나래']);
        expect(a.conflicts).toHaveLength(1);
        // hidden 1~2줄 + 특이사항 맨앞 → 맨 앞줄이 hidden 단계(T2)로 올라간다
        const students = withDetails(roster, { 가온: '맨앞' });
        const b = buildRules(students, { forceFrontRow: ['가온'] });
        expect(b.items.filter((it) => it.names[0] === '가온')).toEqual([
            { type: 'FORCE_FIRST', tier: 2, source: 'hidden', names: ['가온'] },
        ]);
    });

    it('4. 앞쪽 규칙과 뒷자리 희망이 함께 있으면 앞쪽 규칙이 이긴다', () => {
        const students = withDetails(roster, { 가온: '키큼', 나래: '키큼' });
        const r = buildRules(students, { forceFirstRow: ['가온'], forceFrontRow: ['나래'] });
        expect(r.preferBackRow).toEqual([]);
        expect(r.conflicts).toHaveLength(2);
        expect(r.conflicts[0].kept).toContain('맨 앞줄');
        expect(r.conflicts[0].dropped).toContain('뒷자리 희망');
        // 특이사항끼리도 마찬가지(맨앞 + 키큼)
        const both = buildRules(withDetails(roster, { 다온: '맨앞, 키큼' }), {});
        expect(both.preferBackRow).toEqual([]);
        expect(both.forceFirstRow).toEqual(['다온']);
    });

    it('5. 뒷줄 금지와 뒷자리 희망은 둘 다 유지되고, 뒤에서 두 번째 줄이 둘을 모두 만족한다', () => {
        const students = withDetails(mk(8), { 나래: '키큼' });
        const r = buildRules(students, { noBackRow: ['나래'] });
        expect(r.noBackRow).toEqual(['나래']);
        expect(r.preferBackRow).toEqual(['나래']);
        expect(r.conflicts).toEqual([]);
        const seats = makeSeats(3, 4);
        const res = solve({ students, seats, rules: r });
        const geo = buildGeometry(seats);
        expect(geo.rowOf[seatOf(res.assignments, '나래')]).toBe(2); // 4줄 중 3줄(뒤에서 두 번째)
        expect(res.unmet).toEqual([]);
    });

    it('5b. 줄이 2줄뿐이면 뒷줄 금지(단계 우선)가 이긴다', () => {
        const students = withDetails(mk(4), { 나래: '키큼' });
        const r = buildRules(students, { noBackRow: ['나래'] });
        const seats = makeSeats(2, 2);
        const res = solve({ students, seats, rules: r });
        const geo = buildGeometry(seats);
        expect(geo.rowOf[seatOf(res.assignments, '나래')]).toBe(0);
        expect(res.unmet).toEqual([]);
    });

    it('6. hidden과 특이사항이 반대 방향이면 4·5번과 단계 순서로 해결된다', () => {
        const students = withDetails(roster, { 가온: '키큼', 나래: '키큼' });
        const r = buildRules(students, { forceFirstRow: ['가온'], noBackRow: ['나래'] });
        expect(r.items.find((it) => it.type === 'PREFER_BACK' && it.names[0] === '가온')).toBeUndefined(); // 앞쪽이 이김
        expect(r.items.find((it) => it.type === 'PREFER_BACK' && it.names[0] === '나래')).toBeTruthy(); // 뒷줄 금지와 공존
        const seats = makeSeats(4, 3);
        const res = solve({ students, seats, rules: r });
        const geo = buildGeometry(seats);
        expect(geo.rowOf[seatOf(res.assignments, '가온')]).toBe(0);
        expect(res.unmet).toEqual([]);
    });

    it('7. 명단에 없는 이름은 그 규칙을 버리고 경고한다', () => {
        const r = buildRules(roster, {
            forceFirstRow: ['가온, 김서쥰'], avoidPairs: ['나래,오타이름'], forcePairs: ['다온,없는이'],
        });
        expect(r.forceFirstRow).toEqual(['가온']);
        expect(r.avoidPairs).toEqual([]);
        expect(r.forcePairs).toEqual([]);
        expect(r.warnings).toContain("히든 시트의 '김서쥰'은 명단에 없어요");
        expect(r.warnings).toContain("히든 시트의 '오타이름'은 명단에 없어요");
        expect(r.warnings).toContain("히든 시트의 '없는이'은 명단에 없어요");
        // 특이사항의 짝 이름이 명단에 없을 때
        const n = buildRules(withDetails(roster, { 가온: '철수와 짝' }), {});
        expect(n.forcePairs).toEqual([]);
        expect(n.warnings.some((w) => w.includes('철수') && w.includes('명단에 없어요'))).toBe(true);
    });

    it('8. 같은 이름이 2명 이상이면 두 학생 모두에 적용하고 경고한다', () => {
        const dup = [...mk(4), { id: '99', name: '가온', gender: '여', details: '', note: '' }];
        const r = buildRules(dup, { forceFirstRow: ['가온'] });
        expect(r.warnings).toContain("'가온'이 2명이라 규칙이 둘 다에 적용돼요");
        // 규칙이 걸리지 않은 같은 이름에는 경고하지 않는다
        expect(buildRules(dup, {}).warnings).toEqual([]);
        const seats = makeSeats(3, 2);
        const res = solve({ students: dup, seats, rules: r });
        const geo = buildGeometry(seats);
        Object.entries(res.assignments).filter(([, s]) => s.name === '가온').forEach(([sid]) => {
            expect(geo.rowOf[sid]).toBe(0);
        });
    });

    it('9. 자기 자신과의 짝은 버린다', () => {
        const r = buildRules(roster, { avoidPairs: ['가온,가온'], forcePairs: ['나래, 나래'] });
        expect(r.avoidPairs).toEqual([]);
        expect(r.forcePairs).toEqual([]);
        const n = buildRules(withDetails(roster, { 가온: '가온과 짝' }), {});
        expect(n.forcePairs).toEqual([]);
        // 솔버에 직접 넘겨도 무시한다
        expect(() => solve({ students: roster, seats: makeSeats(4, 2), rules: { avoidPairs: [['가온', '가온']] } })).not.toThrow();
    });

    it('10. 용량 부족: 가능한 만큼 지키고 못 지킨 요청은 사유와 함께 안내한다', () => {
        const students = mk(8);
        const r = buildRules(students, { forceFirstRow: ['가온,나래,다온,라온,마루'] });
        const seats = makeSeats(3, 3); // 첫 줄 3석
        const res = solve({ students, seats, rules: r });
        const geo = buildGeometry(seats);
        const inFirst = ['가온', '나래', '다온', '라온', '마루'].filter((n) => geo.rowOf[seatOf(res.assignments, n)] === 0);
        expect(inFirst).toHaveLength(3);
        expect(res.unmet).toHaveLength(2);
        res.unmet.forEach((u) => {
            expect(u).toMatchObject({ type: 'FORCE_FIRST', tier: 2, source: 'hidden' });
            expect(u.reason).toMatch(/맨 앞줄 요청: \d줄에 앉았어요/);
            expect(u.students).toHaveLength(1);
        });
        expect(res.satisfied.filter((s) => s.type === 'FORCE_FIRST')).toHaveLength(3);
        expect(res.scoreVector).toEqual([0, 0, 6, 0, 0, 0]);
    });

    it('11. 좌석이 학생보다 적으면 규칙이 많은 학생부터 앉히고 못 앉은 학생을 안내한다', () => {
        const students = mk(8);
        const r = buildRules(students, { forceFirstRow: ['가온'], avoidPairs: ['나래,다온'], noBackRow: ['라온'] });
        const seats = makeSeats(2, 3); // 6석
        for (let seed = 1; seed <= 6; seed++) {
            const res = solveArrangement({ maxAttempts: 200, students, seats, rules: r, rng: mulberry32(seed) });
            expect(Object.keys(res.assignments)).toHaveLength(6);
            expect(res.unplaced).toHaveLength(2);
            const placed = new Set(Object.values(res.assignments).map((s) => s.name));
            ['가온', '나래', '다온', '라온'].forEach((n) => expect(placed.has(n)).toBe(true));
            expect(res.warnings.some((w) => w.includes('좌석이 부족해 2명'))).toBe(true);
            res.unplaced.forEach((s) => expect(res.warnings.join(' ')).toContain(s.name));
        }
    });
});

// ── 각 규칙 단독 만족 ─────────────────────────────────────
describe('규칙 하나씩 단독으로 만족', () => {
    const students = mk(12);
    const seats = makeSeats(4, 3);
    const geo = buildGeometry(seats);

    const cases = [
        ['T0 지정석', { designations: { 'seat-1': '여', 'seat-2': '남', 'seat-3': '여', 'seat-4': '남' } },
            (r) => ['seat-1', 'seat-3'].every((s) => r.assignments[s].gender === '여')],
        ['T1 짝 금지', { rules: buildRules(students, { avoidPairs: ['가온,나래'] }) },
            (r) => !geo.adjacent[seatOf(r.assignments, '가온')].has(seatOf(r.assignments, '나래'))],
        ['T2 맨 앞줄', { rules: buildRules(students, { forceFirstRow: ['가온'] }) },
            (r) => geo.rowOf[seatOf(r.assignments, '가온')] === 0],
        ['T2 1~2줄', { rules: buildRules(students, { forceFrontRow: ['가온'] }) },
            (r) => geo.rowOf[seatOf(r.assignments, '가온')] <= 1],
        ['T2 뒷줄 금지', { rules: buildRules(students, { noBackRow: ['가온'] }) },
            (r) => geo.rowOf[seatOf(r.assignments, '가온')] < geo.lastRow],
        ['T2 짝 희망', { rules: buildRules(students, { forcePairs: ['가온,나래'] }) },
            (r) => geo.partner[seatOf(r.assignments, '가온')].has(seatOf(r.assignments, '나래'))],
        ['T3 특이사항 맨앞', { rules: buildRules(withDetails(students, { 가온: '맨앞' }), {}) },
            (r) => geo.rowOf[seatOf(r.assignments, '가온')] === 0],
        ['T3 특이사항 시력', { rules: buildRules(withDetails(students, { 가온: '시력' }), {}) },
            (r) => geo.rowOf[seatOf(r.assignments, '가온')] <= 1],
        ['T3 특이사항 뒷자리 제외', { rules: buildRules(withDetails(students, { 가온: '뒷자리 제외' }), {}) },
            (r) => geo.rowOf[seatOf(r.assignments, '가온')] < geo.lastRow],
        ['T3 특이사항 키큼', { rules: buildRules(withDetails(students, { 가온: '키큼' }), {}) },
            (r) => geo.rowOf[seatOf(r.assignments, '가온')] >= geo.lastRow - 1],
        ['T3 특이사항 ○○와 짝', { rules: buildRules(withDetails(students, { 가온: '나래와 짝' }), {}) },
            (r) => geo.partner[seatOf(r.assignments, '가온')].has(seatOf(r.assignments, '나래'))],
        ['T4 자동 남녀', { options: { autoGenderMix: true } },
            (r) => Object.keys(r.assignments).every((sid) => [...geo.partner[sid]].every((p) => !r.assignments[p] || r.assignments[p].gender !== r.assignments[sid].gender))],
        ['T4 이전 자리 피하기', {
            options: { avoidPrevSeat: true },
            lastAssignments: Object.fromEntries(students.map((s, i) => [`seat-${i + 1}`, s])),
        }, (r) => Object.entries(r.assignments).every(([sid, s]) => `seat-${s.id}` !== sid)],
    ];
    cases.forEach(([label, extra, ok]) => {
        it(label, () => {
            for (let seed = 1; seed <= 3; seed++) {
                const res = solveArrangement({ maxAttempts: 300, students, seats, rng: mulberry32(seed), ...extra });
                expect(ok(res)).toBe(true);
                expect(res.unmet).toEqual([]);
                expect(res.scoreVector.slice(0, 5)).toEqual([0, 0, 0, 0, 0]);
            }
        });
    });

    it('T4 이전 짝 피하기', () => {
        const last = {};
        students.forEach((s, i) => { last[`seat-${i + 1}`] = s; });
        const res = solve({ students, seats, lastAssignments: last, options: { avoidPrevPartner: true } });
        expect(res.unmet).toEqual([]);
    });

    it('T5 자동 남녀: 짝이 아닌 인접 학생도 되도록 다른 성별 (안내 목록에는 없음)', () => {
        const res = solve({ students, seats, options: { autoGenderMix: true } });
        expect(res.scoreVector[5]).toBe(0);
        expect(res.unmet.every((u) => u.tier <= 4)).toBe(true);
    });
});

// ── 점수 벡터·사전식 비교 ─────────────────────────────────
describe('점수 벡터', () => {
    it('compareScore는 높은 단계가 항상 이긴다', () => {
        expect(compareScore([0, 0, 0, 0, 99, 99], [0, 0, 0, 1, 0, 0])).toBeLessThan(0);
        expect(compareScore([0, 1, 0, 0, 0, 0], [0, 0, 9, 9, 9, 9])).toBeGreaterThan(0);
        expect(compareScore([1, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0])).toBe(0);
        expect(compareScore([0, 0, 0, 0, 0, 1], [0, 0, 0, 0, 0, 2])).toBeLessThan(0);
    });

    it('weightedScore는 호환용 가중합(단계가 클수록 큰 자리)', () => {
        expect(weightedScore([1, 2, 3, 4, 5, 6])).toBe(1e10 + 2e8 + 3e6 + 4e4 + 5e2 + 6);
        expect(weightedScore([0, 0, 0, 0, 0, 0])).toBe(0);
    });

    it('A1: 단순 합산이라면 짝 금지(250)를 어기는 쪽이 이기던 상황에서 짝 금지를 지킨다', () => {
        // 한 줄 3석(가-나-다 이웃). 가·다는 남, 나는 여. hidden: 가온·나래 짝 금지, 자동 남녀 ON.
        // 합산(250 < 300)이면 가온·나래를 붙여 앉히고, 사전식이면 짝 금지(T1)를 먼저 지킨다.
        const students = [
            { id: '1', name: '가온', gender: '남', details: '', note: '' },
            { id: '2', name: '나래', gender: '여', details: '', note: '' },
            { id: '3', name: '다온', gender: '남', details: '', note: '' },
        ];
        const seats = makeSeats(3, 1);
        const rules = buildRules(students, { avoidPairs: ['가온,나래'] });
        const geo = buildGeometry(seats);
        for (let seed = 1; seed <= 5; seed++) {
            const res = solveArrangement({
                students, seats, rules, options: { autoGenderMix: true }, rng: mulberry32(seed), maxAttempts: 100,
            });
            expect(geo.adjacent[seatOf(res.assignments, '가온')].has(seatOf(res.assignments, '나래'))).toBe(false);
            expect(res.scoreVector).toEqual([0, 0, 0, 0, 2, 0]);
            expect(types(res.unmet)).toEqual(['SAME_GENDER_PAIR']);
        }
    });

    it('A1: 맨 앞줄(hidden)이 이전 자리 피하기(옵션)보다 먼저다', () => {
        // 첫 줄은 1석(seat-1)이고 가온의 이전 자리가 바로 그 자리다.
        // 합산(100 vs 40)에서도 같지만, 사전식에서는 옵션 위반이 몇 건이든 맨 앞줄을 먼저 지킨다.
        const students = mk(4);
        const seats = [
            { id: 'seat-1', x: 50, y: 100 },
            { id: 'seat-2', x: 50, y: 220 }, { id: 'seat-3', x: 210, y: 220 }, { id: 'seat-4', x: 370, y: 220 },
        ];
        const last = { 'seat-1': students[0], 'seat-2': students[1], 'seat-3': students[2], 'seat-4': students[3] };
        const rules = buildRules(students, { forceFirstRow: ['가온'] });
        const res = solveArrangement({
            students, seats, rules, lastAssignments: last, options: { avoidPrevSeat: true }, rng: mulberry32(3), maxAttempts: 100,
        });
        expect(res.assignments['seat-1'].name).toBe('가온');
        expect(res.scoreVector).toEqual([0, 0, 0, 0, 1, 0]);
        expect(res.unmet.map((u) => u.type)).toEqual(['PREV_SEAT']);
    });
});

// ── 결과 모양·사유 ─────────────────────────────────────────
describe('결과 모양', () => {
    it('unmet/satisfied/conflicts/warnings/scoreVector/score를 돌려준다', () => {
        const students = mk(6);
        const rules = buildRules(students, { forceFirstRow: ['가온', '김서쥰'], avoidPairs: ['나래,다온'] });
        const res = solve({ students, seats: makeSeats(3, 2), rules });
        expect(res.scoreVector).toHaveLength(6);
        expect(typeof res.score).toBe('number');
        expect(res.score).toBe(weightedScore(res.scoreVector));
        expect(Array.isArray(res.unmet)).toBe(true);
        expect(Array.isArray(res.satisfied)).toBe(true);
        expect(res.warnings).toContain("히든 시트의 '김서쥰'은 명단에 없어요");
        expect(res.conflicts).toEqual([]);
        expect(res.satisfied.map((s) => s.type).sort()).toEqual(['AVOID_PAIR', 'FORCE_FIRST']);
        expect(res.summary).toEqual({ total: 2, kept: 2, unmet: 0 });
        res.satisfied.forEach((s) => {
            expect(Object.keys(s).sort()).toEqual(['reason', 'seatIds', 'source', 'students', 'tier', 'type']);
        });
    });

    it('못 지킨 요청의 reason은 학생 이름이 들어간 한국어 사실 문장이다', () => {
        const students = mk(4);
        const seats = makeSeats(4, 1); // 한 줄, 이웃이 모두 짝
        const rules = buildRules(students, { avoidPairs: ['가온,나래'], forcePairs: ['다온,라온'] });
        // 억지 배치: 가온-나래 붙음, 다온·라온도 붙음
        const a = { 'seat-1': students[0], 'seat-2': students[1], 'seat-3': students[2], 'seat-4': students[3] };
        const sc = scoreArrangement(a, { seats, rules });
        const avoid = sc.unmet.find((u) => u.type === 'AVOID_PAIR');
        expect(avoid.reason).toBe('가온·나래 짝 금지: 짝으로 앉았어요');
        expect(avoid).toMatchObject({ tier: 1, source: 'hidden', students: ['가온', '나래'] });
        expect(sc.satisfied.find((u) => u.type === 'FORCE_PAIR').reason).toBe('다온·라온 짝 희망: 짝으로 앉았어요');
        // 짝 희망: 앞뒤로만 인접
        const seats2 = [{ id: 's1', x: 50, y: 100 }, { id: 's2', x: 50, y: 220 }, { id: 's3', x: 700, y: 100 }];
        const sc2 = scoreArrangement({ s1: students[2], s2: students[3], s3: students[0] }, { seats: seats2, rules });
        expect(sc2.unmet.find((u) => u.type === 'FORCE_PAIR').reason).toBe('다온·라온 짝 희망: 짝이 되지 못하고 앞뒤 자리');
        expect(sc2.vector).toEqual([0, 0, 1, 0, 0, 0]);
        const sc3 = scoreArrangement({ s1: students[2], s3: students[3] }, { seats: seats2, rules });
        expect(sc3.unmet.find((u) => u.type === 'FORCE_PAIR').reason).toBe('다온·라온 짝 희망: 서로 떨어져 앉았어요');
        expect(sc3.vector).toEqual([0, 0, 2, 0, 0, 0]);
    });

    it('빈 입력에서도 새 필드가 있고 예외를 던지지 않는다', () => {
        const res = solveArrangement(undefined);
        expect(res).toMatchObject({ unmet: [], satisfied: [], conflicts: [], warnings: [] });
        expect(res.scoreVector).toHaveLength(6);
        const r2 = solveArrangement({ students: mk(2), seats: [], rules: null, options: null });
        expect(r2.unplaced).toHaveLength(2);
        expect(r2.scoreVector).toHaveLength(6);
    });

    it('지정석 위반은 T0로 센다', () => {
        const students = mk(2, () => '남');
        const seats = makeSeats(2, 1);
        const res = solve({ students, seats, designations: { 'seat-1': '여' } });
        expect(res.scoreVector[0]).toBe(1);
        expect(res.unmet[0]).toMatchObject({ type: 'DESIGNATION', tier: 0, source: 'designation' });
    });

    it('고정석은 이동하지 않고 규칙 판단에는 포함된다', () => {
        const students = mk(6);
        const seats = makeSeats(3, 2);
        const rules = buildRules(students, { forceFirstRow: ['가온'] });
        const res = solve({ students, seats, rules, fixedAssignments: { 'seat-6': students[0] } });
        expect(res.assignments['seat-6'].name).toBe('가온');
        expect(res.unmet.map((u) => u.type)).toEqual(['FORCE_FIRST']);
        expect(res.scoreVector).toEqual([0, 0, 3, 0, 0, 0]);
    });
});

// ── 결정성·성능 ───────────────────────────────────────────
describe('결정성과 성능', () => {
    const students = mk(20);
    const seats = makeSeats(5, 4);
    const rules = buildRules(withDetails(students, { 마루: '시력', 바다: '키큼' }), {
        avoidPairs: ['가온,나래,다온'], forcePairs: ['라온,마루'], forceFirstRow: ['사랑'], noBackRow: ['아름'],
    });
    const run = (seed) => solveArrangement({ students, seats, rules, options: { autoGenderMix: true, avoidPrevSeat: true }, rng: mulberry32(seed) });

    it('같은 rng 시드면 같은 결과', () => {
        const a = run(5);
        const b = run(5);
        expect(b.assignments).toEqual(a.assignments);
        expect(b.scoreVector).toEqual(a.scoreVector);
        expect(b.unmet).toEqual(a.unmet);
    });

    it('시드가 달라도 점수 벡터는 모든 규칙을 만족(가능한 입력)', () => {
        [1, 2, 3, 4].forEach((seed) => expect(run(seed).scoreVector.slice(0, 4)).toEqual([0, 0, 0, 0]));
    });

    it('40명·40석 규칙 다수가 3초 안에 끝난다(명세 목표 1초)', () => {
        const st = Array.from({ length: 40 }, (_, i) => ({
            id: String(i + 1), name: `학생${i + 1}`, gender: i % 2 ? '여' : '남', details: i % 9 === 3 ? '시력' : '', note: '',
        }));
        const hidden = {
            avoidPairs: ['학생1,학생2', '학생3,학생4,학생5'],
            forcePairs: ['학생6,학생7', '학생8,학생9'],
            noBackRow: ['학생10, 학생11'], forceFrontRow: ['학생12'], forceFirstRow: ['학생13,학생14'],
        };
        const rls = buildRules(st, hidden);
        const sts = makeSeats(8, 5);
        const opts = { autoGenderMix: true, avoidPrevSeat: true, avoidPrevPartner: true };
        const last = Object.fromEntries(st.map((s, i) => [`seat-${i + 1}`, s]));
        const t0 = performance.now();
        const res = solveArrangement({
            students: st, seats: sts, rules: rls, options: opts, lastAssignments: last, rng: mulberry32(11),
        });
        const elapsed = performance.now() - t0;
        console.log(`40명/40석 풀이 시간: ${Math.round(elapsed)}ms`);
        expect(elapsed).toBeLessThan(3000);
        expect(Object.keys(res.assignments)).toHaveLength(40);
        // 독립 검사기와 일치
        const ref = checkArrangement({
            seats: sts, assignments: res.assignments, items: rls.items, options: opts, lastAssignments: last,
        });
        expect(res.scoreVector).toEqual(ref.vector);
    });
});
