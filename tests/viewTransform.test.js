import { describe, it, expect } from 'vitest';
import {
    getSeatBounds, toViewPosition, computeStageLayout, normalizePodiumPosition,
} from '../src/lib/viewTransform.js';

const SZ = { w: 105, h: 85 };
const grid = (cols, rows) => {
    const out = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        out.push({ id: `s${r * cols + c + 1}`, x: 50 + c * 160, y: 100 + r * 120 });
    }
    return out;
};
const view = (seats, mode) => {
    const b = getSeatBounds(seats, SZ);
    return seats.map((s) => ({ id: s.id, ...toViewPosition(s, b, mode, SZ) }));
};
const overlap = (a, b) => a.x < b.x + SZ.w && b.x < a.x + SZ.w && a.y < b.y + SZ.h && b.y < a.y + SZ.h;

describe('viewTransform', () => {
    it('top 모드는 저장 좌표를 그대로 돌려준다', () => {
        const seats = grid(4, 3);
        const v = view(seats, 'top');
        v.forEach((p, i) => expect(p).toMatchObject({ x: seats[i].x, y: seats[i].y }));
    });

    it('두 번 적용하면 원래 좌표(involution)', () => {
        const seats = [{ id: 'a', x: 13, y: 7 }, { id: 'b', x: 400, y: 233 }, { id: 'c', x: 90, y: 310 }];
        const b = getSeatBounds(seats, SZ);
        const once = seats.map((s) => ({ ...s, ...toViewPosition(s, b, 'bottom', SZ) }));
        const twice = once.map((s) => ({ ...s, ...toViewPosition(s, b, 'bottom', SZ) }));
        twice.forEach((p, i) => expect(p).toMatchObject({ x: seats[i].x, y: seats[i].y }));
    });

    it('경계 상자를 보존한다', () => {
        const seats = grid(6, 5);
        const b = getSeatBounds(seats, SZ);
        const vs = view(seats, 'bottom');
        const vb = getSeatBounds(vs, SZ);
        expect(vb).toEqual(b);
    });

    it('교탁에 가장 가까운 줄(맨 앞줄)이 bottom에서 화면 맨 아래 줄이 된다', () => {
        const seats = grid(4, 3);
        const vs = view(seats, 'bottom');
        const front = vs.filter((p) => seats.find((s) => s.id === p.id).y === 100);
        const maxY = Math.max(...vs.map((p) => p.y));
        front.forEach((p) => expect(p.y).toBe(maxY));
    });

    it('학생 기준 가장 왼쪽 좌석이 bottom에서 화면 오른쪽 끝이 된다', () => {
        const seats = grid(4, 3);
        const vs = view(seats, 'bottom');
        const maxX = Math.max(...vs.map((p) => p.x));
        vs.filter((p) => seats.find((s) => s.id === p.id).x === 50).forEach((p) => expect(p.x).toBe(maxX));
    });

    it('정확한 점대칭: 중심점 합이 경계 중심의 2배', () => {
        const seats = [{ id: 'a', x: 20, y: 30 }, { id: 'b', x: 333, y: 71 }, { id: 'c', x: 140, y: 260 }];
        const b = getSeatBounds(seats, SZ);
        const cx = (b.minX + b.maxX) / 2;
        const cy = (b.minY + b.maxY) / 2;
        view(seats, 'bottom').forEach((p, i) => {
            expect(p.x + SZ.w / 2 + seats[i].x + SZ.w / 2).toBeCloseTo(2 * cx);
            expect(p.y + SZ.h / 2 + seats[i].y + SZ.h / 2).toBeCloseTo(2 * cy);
        });
    });

    it('빈 배열·좌석 1개·이상한 값에도 안전하다', () => {
        expect(getSeatBounds([], SZ)).toBeNull();
        expect(getSeatBounds(undefined, SZ)).toBeNull();
        expect(toViewPosition({ x: 5, y: 6 }, null, 'bottom', SZ)).toEqual({ x: 5, y: 6 });
        const one = [{ id: 'a', x: 40, y: 50 }];
        expect(view(one, 'bottom')[0]).toMatchObject({ x: 40, y: 50 });
        const odd = [{ id: 'a', x: NaN, y: undefined }, { id: 'b', x: 10, y: 10 }];
        view(odd, 'bottom').forEach((p) => { expect(Number.isFinite(p.x)).toBe(true); expect(Number.isFinite(p.y)).toBe(true); });
        expect(normalizePodiumPosition('bottom')).toBe('bottom');
        expect(normalizePodiumPosition('weird')).toBe('top');
        expect(normalizePodiumPosition(undefined)).toBe('top');
    });

    it('겹치지 않던 불규칙(모둠형) 좌석은 변환 후에도 겹치지 않는다', () => {
        const seats = [
            { id: 'a', x: 0, y: 0 }, { id: 'b', x: 105, y: 0 }, { id: 'c', x: 0, y: 85 },
            { id: 'd', x: 105, y: 85 }, { id: 'e', x: 400, y: 30 }, { id: 'f', x: 505, y: 30 }, { id: 'g', x: 450, y: 200 },
        ];
        const vs = view(seats, 'bottom');
        for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) {
            expect(overlap(seats[i], seats[j])).toBe(false);
            expect(overlap(vs[i], vs[j])).toBe(false);
        }
    });

    it('무대 레이아웃: 두 모드의 높이가 같고 교탁·좌석이 무대 안에 들어간다', () => {
        const c = { topPad: 20, deskH: 112, deskGap: 28, stagePad: 32 };
        const seats = grid(6, 5);
        for (const mode of ['top', 'bottom']) {
            const L = computeStageLayout(seats, SZ, mode, c);
            expect(L.h).toBe(computeStageLayout(seats, SZ, 'top', c).h);
            const vs = view(seats, mode);
            const tops = vs.map((p) => p.y + L.offY);
            const lefts = vs.map((p) => p.x + L.offX);
            expect(Math.min(...tops)).toBeGreaterThanOrEqual(0);
            expect(Math.max(...tops) + SZ.h).toBeLessThanOrEqual(L.h);
            expect(Math.min(...lefts)).toBeGreaterThanOrEqual(0);
            expect(Math.max(...lefts) + SZ.w).toBeLessThanOrEqual(L.w);
            expect(L.podiumTop + c.deskH).toBeLessThanOrEqual(L.h);
            // 교탁과 좌석이 겹치지 않는다
            const seatTop = Math.min(...tops);
            const seatBottom = Math.max(...tops) + SZ.h;
            if (mode === 'top') expect(L.podiumTop + c.deskH + c.deskGap).toBe(seatTop);
            else expect(seatBottom + c.deskGap).toBe(L.podiumTop);
        }
        expect(computeStageLayout([], SZ, 'bottom', c).w).toBe(640);
    });
});
