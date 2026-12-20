// 속성 테스트(명세 §7): 무작위 반 200개를 풀고, solver 코드를 쓰지 않는 독립 검사기로 다시 채점해 대조한다.
import { describe, it, expect } from 'vitest';
import { buildRules } from '../src/lib/noteParser.js';
import { solveArrangement } from '../src/lib/seatSolver.js';
import {
    checkArrangement, refCompare, violationKey, refRows, refIsPartner,
} from './helpers/referenceChecker.js';

function mulberry32(a) {
    return function () {
        let t = (a += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const CASES = 200;
const SEPARATORS = [',', ', ', '·', '/', ';', '\n', ' '];
const NOTE_TEXTS = ['맨앞', '시력', '앞자리 희망', '뒷자리 제외', '키큼', '뒷자리 희망'];

/** 책상 2개씩 짝을 이루는 좌석 배치: 같은 책상 dx=160, 책상 사이 dx=220 */
function deskSeats(cols, rows) {
    const seats = [];
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            seats.push({
                id: `seat-${r * cols + c + 1}`,
                x: 50 + c * 160 + Math.floor(c / 2) * 60,
                y: 100 + r * 120,
            });
        }
    }
    return seats;
}

function makeRoster(n, rng) {
    return Array.from({ length: n }, (_, i) => ({
        id: String(i + 1),
        name: `학생${String.fromCharCode(0xac00 + i)}`,
        gender: rng() < 0.15 ? '' : (rng() < 0.5 ? '남' : '여'),
        details: '',
        note: '',
    }));
}

const pick = (arr, rng) => arr[Math.floor(rng() * arr.length)];
const pickN = (arr, k, rng) => {
    const pool = [...arr];
    const out = [];
    while (out.length < k && pool.length) out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    return out;
};
const cell = (names, rng) => names.join(pick(SEPARATORS, rng));

/** 무작위 hidden 규칙(충돌·오타 이름·3명 칸 포함) */
function randomHidden(roster, rng, maxRules) {
    const names = roster.map((s) => s.name);
    const hidden = { avoidPairs: [], forcePairs: [], noBackRow: [], forceFrontRow: [], forceFirstRow: [] };
    const count = Math.floor(rng() * (maxRules + 1));
    for (let i = 0; i < count; i++) {
        const kind = pick(Object.keys(hidden), rng);
        const typo = rng() < 0.1;
        if (kind === 'avoidPairs' || kind === 'forcePairs') {
            const k = rng() < 0.15 ? 3 : 2;
            const picked = pickN(names, k, rng);
            if (typo) picked[picked.length - 1] = '없는이름';
            hidden[kind].push(cell(picked, rng));
        } else {
            const k = rng() < 0.2 ? 2 : 1;
            const picked = pickN(names, k, rng);
            if (typo) picked[0] = '오타이름';
            hidden[kind].push(cell(picked, rng));
        }
    }
    return hidden;
}

function randomCase(seed) {
    const rng = mulberry32(seed * 7919 + 13);
    const n = 15 + Math.floor(rng() * 21); // 15~35
    const cols = 4 + Math.floor(rng() * 3); // 4~6
    const short = rng() < 0.08;
    const rows = Math.max(2, Math.ceil(n / cols) + (short ? -1 : Math.floor(rng() * 2)));
    const seats = deskSeats(cols, rows);
    const roster = makeRoster(n, rng);

    // 특이사항
    pickN(roster, Math.floor(rng() * 5), rng).forEach((s) => {
        s.details = rng() < 0.2 ? `${pick(roster, rng).name}와 짝` : pick(NOTE_TEXTS, rng);
    });
    // 같은 이름 학생(가끔)
    if (rng() < 0.1) roster[n - 1].name = roster[0].name;

    const hidden = randomHidden(roster, rng, 8);
    const rules = buildRules(roster, hidden);

    // 고정 좌석 0~2개(같은 학생은 한 번만)
    const fixedAssignments = {};
    const fixedIds = new Set();
    pickN(roster, Math.floor(rng() * 3), rng).forEach((s) => {
        const sid = pick(seats, rng).id;
        if (fixedAssignments[sid] || fixedIds.has(s.id)) return;
        fixedAssignments[sid] = s;
        fixedIds.add(s.id);
    });

    const designations = {};
    if (rng() < 0.3) pickN(seats, 1 + Math.floor(rng() * 3), rng).forEach((s) => { designations[s.id] = rng() < 0.5 ? '남' : '여'; });

    const options = {
        autoGenderMix: rng() < 0.5, avoidPrevSeat: rng() < 0.4, avoidPrevPartner: rng() < 0.4,
    };
    const lastAssignments = {};
    if (options.avoidPrevSeat || options.avoidPrevPartner) {
        const shuffled = pickN(roster, roster.length, rng);
        seats.slice(0, shuffled.length).forEach((s, i) => { lastAssignments[s.id] = shuffled[i]; });
    }
    return {
        roster, seats, rules, fixedAssignments, designations, options, lastAssignments, rng: mulberry32(seed),
    };
}

function runCase(c) {
    const res = solveArrangement({
        students: c.roster, seats: c.seats, rules: c.rules, fixedAssignments: c.fixedAssignments,
        designations: c.designations, options: c.options, lastAssignments: c.lastAssignments,
        maxAttempts: 150, rng: c.rng,
    });
    const ref = checkArrangement({
        seats: c.seats, assignments: res.assignments, items: c.rules.items,
        designations: c.designations, lastAssignments: c.lastAssignments, options: c.options,
    });
    return { res, ref };
}

describe(`속성 테스트: 무작위 반 ${CASES}개`, () => {
    const cases = Array.from({ length: CASES }, (_, i) => randomCase(i + 1));
    const outcomes = cases.map((c) => runCase(c));

    it('(a) solver의 unmet과 점수 벡터가 독립 검사기 결과와 정확히 같다', () => {
        outcomes.forEach(({ res, ref }, i) => {
            const solverKeys = res.unmet.map((u) => violationKey(u)).sort();
            const refKeys = ref.violations.map((v) => violationKey(v)).sort();
            expect(solverKeys, `case ${i + 1} unmet`).toEqual(refKeys);
            expect(res.scoreVector, `case ${i + 1} vector`).toEqual(ref.vector);
            res.unmet.forEach((u) => {
                expect(typeof u.reason).toBe('string');
                expect(u.reason.length).toBeGreaterThan(0);
                expect(u.students.length).toBeGreaterThan(0);
                expect(u.seatIds.length).toBeGreaterThan(0);
            });
        });
    });

    it('(b) 모든 학생이 정확히 한 번 배치되고(좌석 부족분 제외) 고정석은 그대로다', () => {
        outcomes.forEach(({ res }, i) => {
            const c = cases[i];
            const placedIds = Object.values(res.assignments).map((s) => String(s.id));
            expect(new Set(placedIds).size, `case ${i + 1} 중복 배치`).toBe(placedIds.length);
            const unplacedIds = res.unplaced.map((s) => String(s.id));
            expect(new Set([...placedIds, ...unplacedIds]).size).toBe(c.roster.length);
            expect(placedIds.length + unplacedIds.length).toBe(c.roster.length);
            if (c.seats.length >= c.roster.length) expect(unplacedIds, `case ${i + 1} 좌석이 충분한데 미배치`).toEqual([]);
            else expect(placedIds.length, `case ${i + 1} 좌석 수`).toBe(c.seats.length);
            Object.entries(c.fixedAssignments).forEach(([sid, st]) => {
                expect(res.assignments[sid]?.id, `case ${i + 1} 고정석 ${sid}`).toBe(st.id);
            });
            Object.keys(res.assignments).forEach((sid) => expect(c.seats.some((s) => s.id === sid)).toBe(true));
        });
    });

    it('(c) 규칙이 적고 좌석이 넉넉한 입력은 T0~T2 위반이 0이다', () => {
        for (let k = 0; k < 120; k++) {
            const rng = mulberry32(90000 + k);
            const n = 15 + Math.floor(rng() * 21);
            const cols = 4 + Math.floor(rng() * 3);
            const rows = Math.ceil(n / cols) + 1; // 좌석이 넉넉하다
            const seats = deskSeats(cols, rows);
            const roster = makeRoster(n, rng);
            // 서로 다른 학생에게 걸린 단순 규칙 최대 3개
            const names = pickN(roster.map((s) => s.name), 6, rng);
            const hidden = { avoidPairs: [], forcePairs: [], noBackRow: [], forceFrontRow: [], forceFirstRow: [] };
            const ruleCount = 1 + Math.floor(rng() * 3);
            let p = 0;
            for (let i = 0; i < ruleCount; i++) {
                const kind = pick(['avoidPairs', 'forcePairs', 'noBackRow', 'forceFrontRow', 'forceFirstRow'], rng);
                if (kind === 'avoidPairs' || kind === 'forcePairs') {
                    hidden[kind].push(cell([names[p], names[p + 1]], rng));
                    p += 2;
                } else {
                    hidden[kind].push(names[p]);
                    p += 1;
                }
            }
            const rules = buildRules(roster, hidden);
            const res = solveArrangement({
                students: roster, seats, rules, maxAttempts: 150, rng: mulberry32(k + 1),
            });
            const ref = checkArrangement({ seats, assignments: res.assignments, items: rules.items });
            expect(ref.vector.slice(0, 3), `satisfiable case ${k} ${JSON.stringify(hidden)}`).toEqual([0, 0, 0]);
            expect(res.scoreVector.slice(0, 3)).toEqual([0, 0, 0]);
        }
    });

    it('(d) 두 좌석을 교환해서 점수 벡터가 더 좋아지는 경우가 없다(국소 최적)', () => {
        outcomes.forEach(({ res, ref }, i) => {
            const c = cases[i];
            const free = c.seats.map((s) => s.id).filter((sid) => !c.fixedAssignments[sid]);
            for (let a = 0; a < free.length; a++) {
                for (let b = a + 1; b < free.length; b++) {
                    const x = res.assignments[free[a]];
                    const y = res.assignments[free[b]];
                    if (!x && !y) continue;
                    const swapped = { ...res.assignments };
                    if (y) swapped[free[a]] = y; else delete swapped[free[a]];
                    if (x) swapped[free[b]] = x; else delete swapped[free[b]];
                    const sw = checkArrangement({
                        seats: c.seats, assignments: swapped, items: c.rules.items,
                        designations: c.designations, lastAssignments: c.lastAssignments, options: c.options,
                    });
                    expect(
                        refCompare(sw.vector, ref.vector) < 0,
                        `case ${i + 1}: ${free[a]}↔${free[b]} 교환이 ${ref.vector} → ${sw.vector}로 개선`,
                    ).toBe(false);
                }
            }
        });
    });

    it('독립 검사기 자체 점검: 행 계산과 짝 판정', () => {
        const seats = deskSeats(4, 3);
        const { rowOf, lastRow } = refRows(seats);
        expect(lastRow).toBe(2);
        expect(rowOf['seat-1']).toBe(0);
        expect(rowOf['seat-12']).toBe(2);
        expect(refIsPartner(seats[0], seats[1])).toBe(true);
        expect(refIsPartner(seats[1], seats[2])).toBe(false); // 책상 사이는 짝이 아니다
        expect(refRows([{ id: 'a', x: 0, y: 100 }, { id: 'b', x: 0, y: 130 }, { id: 'c', x: 0, y: 200 }]).rowOf)
            .toEqual({ a: 0, b: 0, c: 1 });
    });

    it('생성된 입력이 충돌·경고·미배치를 실제로 포함한다(생성기 점검)', () => {
        expect(cases.some((c) => c.rules.conflicts.length > 0)).toBe(true);
        expect(cases.some((c) => c.rules.warnings.some((w) => w.includes('명단에 없어요')))).toBe(true);
        expect(cases.some((c) => c.rules.warnings.some((w) => w.includes('3명 이상')))).toBe(true);
        expect(outcomes.some(({ res }) => res.unplaced.length > 0)).toBe(true);
        expect(outcomes.some(({ res }) => res.unmet.length > 0)).toBe(true);
        expect(outcomes.some(({ res }) => res.unmet.length === 0)).toBe(true);
    });
});
