import { describe, it, expect } from 'vitest';
import { solveArrangement, buildGeometry } from '../src/lib/seatSolver.js';

// 고정 시드 난수
function mulberry32(a) {
    return function () {
        let t = (a += 0x6d2b79f5);
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// 좌석 간격: 가로 160, 세로 120 (resetLayout과 동일)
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

const NAMES = ['가나', '다라', '마바', '사아', '자차', '카타', '파하', '고노', '도로', '모보',
    '소오', '조초', '코토', '포호', '구누', '두루', '무부', '수우', '주추', '쿠투',
    '푸후', '그느', '드르', '므브', '스으', '즈츠', '크트', '프흐', '기니', '디리'];

function makeStudents(n, genderFn = (i) => (i % 2 === 0 ? '남' : '여')) {
    return Array.from({ length: n }, (_, i) => ({
        id: String(i + 1), name: NAMES[i % NAMES.length] + (i >= NAMES.length ? i : ''), gender: genderFn(i), details: '', note: '',
    }));
}

const seatOf = (assignments, name) => Object.keys(assignments).find((sid) => assignments[sid].name === name);
const base = { maxAttempts: 300 };

describe('solveArrangement', () => {
    it('1. 6명 6석이면 전원 배치', () => {
        const students = makeStudents(6);
        const r = solveArrangement({ ...base, students, seats: makeSeats(3, 2), rng: mulberry32(1) });
        expect(Object.keys(r.assignments)).toHaveLength(6);
        expect(r.unplaced).toHaveLength(0);
        expect(new Set(Object.values(r.assignments).map((s) => s.id)).size).toBe(6);
    });

    it('2. 8명 6석이면 unplaced 2, 예외 없음', () => {
        const r = solveArrangement({ ...base, students: makeStudents(8), seats: makeSeats(3, 2), rng: mulberry32(2) });
        expect(Object.keys(r.assignments)).toHaveLength(6);
        expect(r.unplaced).toHaveLength(2);
    });

    it('3. 학생 0명 / 좌석 0개 / 입력 없음에도 예외가 없다', () => {
        expect(() => solveArrangement({ students: [], seats: makeSeats(3, 2) })).not.toThrow();
        const r1 = solveArrangement({ students: [], seats: makeSeats(3, 2) });
        expect(r1.assignments).toEqual({});
        expect(r1.unplaced).toEqual([]);
        const students = makeStudents(3);
        const r2 = solveArrangement({ students, seats: [] });
        expect(r2.assignments).toEqual({});
        expect(r2.unplaced).toHaveLength(3);
        expect(() => solveArrangement(undefined)).not.toThrow();
        expect(() => solveArrangement({})).not.toThrow();
    });

    it('4. 고정석 학생은 같은 좌석에 그대로 있다', () => {
        const students = makeStudents(6);
        const fixed = { 'seat-5': students[2] };
        const r = solveArrangement({
            ...base, students, seats: makeSeats(3, 2), fixedAssignments: fixed, rng: mulberry32(4),
        });
        expect(r.assignments['seat-5'].id).toBe(students[2].id);
        const ids = Object.values(r.assignments).map((s) => s.id);
        expect(ids).toHaveLength(6);
        expect(new Set(ids).size).toBe(6);
    });

    it('5. 앙숙 쌍이 인접하지 않는다', () => {
        const seats = makeSeats(3, 2);
        const geo = buildGeometry(seats);
        const students = makeStudents(6);
        const [a, b] = [students[0].name, students[1].name];
        for (let seed = 1; seed <= 5; seed++) {
            const r = solveArrangement({
                ...base, students, seats, rules: { avoidPairs: [[a, b]] }, rng: mulberry32(seed),
            });
            expect(geo.adjacent[seatOf(r.assignments, a)].has(seatOf(r.assignments, b))).toBe(false);
            expect(r.score).toBe(0);
        }
    });

    it('6. 단짝 쌍이 인접한다', () => {
        const seats = makeSeats(3, 2);
        const geo = buildGeometry(seats);
        const students = makeStudents(6);
        const [a, b] = [students[0].name, students[5].name];
        for (let seed = 1; seed <= 5; seed++) {
            const r = solveArrangement({
                ...base, students, seats, rules: { forcePairs: [[a, b]] }, rng: mulberry32(seed),
            });
            expect(geo.adjacent[seatOf(r.assignments, a)].has(seatOf(r.assignments, b))).toBe(true);
        }
    });

    it('7. forceFirstRow 학생이 행 0에 있다', () => {
        const seats = makeSeats(3, 2);
        const geo = buildGeometry(seats);
        const students = makeStudents(6);
        const r = solveArrangement({
            ...base, students, seats, rules: { forceFirstRow: [students[4].name] }, rng: mulberry32(7),
        });
        expect(geo.rowOf[seatOf(r.assignments, students[4].name)]).toBe(0);
    });

    it('8. 성별 지정석을 지킬 수 있으면 지킨다', () => {
        const seats = makeSeats(3, 2);
        const students = makeStudents(6); // 남 3, 여 3
        const designations = { 'seat-1': '여', 'seat-2': '여', 'seat-3': '여', 'seat-4': '남', 'seat-5': '남', 'seat-6': '남' };
        const r = solveArrangement({ ...base, students, seats, designations, rng: mulberry32(8) });
        Object.entries(designations).forEach(([sid, g]) => {
            expect(r.assignments[sid].gender).toBe(g);
        });
        expect(r.score).toBe(0);
    });

    it('9. 30명 30석 규칙 여러 개가 2초 안에 끝난다', () => {
        const seats = makeSeats(6, 5);
        const students = makeStudents(30);
        const n = (i) => students[i].name;
        const rules = {
            avoidPairs: [[n(0), n(1)], [n(2), n(3)]],
            forcePairs: [[n(4), n(5)], [n(6), n(7)]],
            noBackRow: [n(8), n(9)],
            forceFrontRow: [n(10)],
            forceFirstRow: [n(11), n(12)],
            preferBackRow: [n(13)],
        };
        const t0 = performance.now();
        const r = solveArrangement({
            students, seats, rules, options: { autoGenderMix: true }, rng: mulberry32(9),
        });
        const elapsed = performance.now() - t0;
        expect(elapsed).toBeLessThan(2000);
        expect(Object.keys(r.assignments)).toHaveLength(30);
        expect(r.unplaced).toHaveLength(0);
    });

    it('id를 숫자/문자열 섞어 써도 고정석 학생이 중복 배치되지 않는다', () => {
        const students = makeStudents(4);
        const fixed = { 'seat-1': { ...students[0], id: 1 } };
        const r = solveArrangement({ ...base, students, seats: makeSeats(2, 2), fixedAssignments: fixed, rng: mulberry32(3) });
        expect(Object.values(r.assignments)).toHaveLength(4);
        expect(new Set(Object.values(r.assignments).map((s) => String(s.id))).size).toBe(4);
    });

    it('직전 좌석 회피 옵션이 반영된다', () => {
        const seats = makeSeats(3, 2);
        const students = makeStudents(6);
        const last = {};
        students.forEach((s, i) => { last[`seat-${i + 1}`] = s; });
        const r = solveArrangement({
            ...base, students, seats, lastAssignments: last, options: { avoidPrevSeat: true }, rng: mulberry32(11),
        });
        Object.entries(r.assignments).forEach(([sid, s]) => expect(last[sid].id).not.toBe(s.id));
    });
});
