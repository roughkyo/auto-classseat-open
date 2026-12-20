import { describe, it, expect, beforeEach, vi } from 'vitest';

// 노드 환경용 간단한 localStorage 목
function installLocalStorage(initial = {}) {
    const data = new Map(Object.entries(initial));
    const mock = {
        getItem: (k) => (data.has(k) ? data.get(k) : null),
        setItem: (k, v) => { data.set(k, String(v)); },
        removeItem: (k) => { data.delete(k); },
        clear: () => data.clear(),
        key: (i) => [...data.keys()][i] ?? null,
        get length() { return data.size; },
    };
    Object.defineProperty(globalThis, 'localStorage', { value: mock, configurable: true, writable: true });
    return mock;
}

async function loadStore() {
    vi.resetModules();
    const mod = await import('../src/store.js');
    return mod.useStore;
}

const st = (id, name, gender = '남') => ({ id: String(id), name, gender, details: '', note: '' });

describe('store v5', () => {
    let ls;
    beforeEach(() => {
        ls = installLocalStorage();
    });

    it('setAssignments는 lastAssignments를 건드리지 않고 commitArrangement는 직전 배치를 넘긴다', async () => {
        const store = await loadStore();
        const a = { 'seat-1': st(1, '가나') };
        const b = { 'seat-2': st(1, '가나') };
        const c = { 'seat-3': st(1, '가나') };

        store.getState().setAssignments(a);
        expect(store.getState().assignments).toEqual(a);
        expect(store.getState().lastAssignments).toEqual({});

        store.getState().commitArrangement(b);
        expect(store.getState().assignments).toEqual(b);
        expect(store.getState().lastAssignments).toEqual(a);

        store.getState().setAssignments(c); // 드래그 등
        expect(store.getState().lastAssignments).toEqual(a);

        store.getState().setAssignments({});
        store.getState().commitArrangement(b); // 현재가 비어 있으면 last 유지
        expect(store.getState().lastAssignments).toEqual(a);
    });

    it('setSeats가 사라진 좌석의 배정·고정·지정·공개 상태를 정리한다', async () => {
        const store = await loadStore();
        store.getState().resetLayout(4);
        store.setState({
            assignments: { 'seat-1': st(1, '가나'), 'seat-4': st(2, '다라') },
            fixedSeats: { 'seat-1': true, 'seat-4': true },
            seatDesignations: { 'seat-2': '여', 'seat-4': '남' },
            uncoveredSeats: { 'seat-3': true, 'seat-4': true },
        });
        store.getState().setSeats(store.getState().seats.slice(0, 3));
        const s = store.getState();
        expect(Object.keys(s.assignments)).toEqual(['seat-1']);
        expect(Object.keys(s.fixedSeats)).toEqual(['seat-1']);
        expect(Object.keys(s.seatDesignations)).toEqual(['seat-2']);
        expect(Object.keys(s.uncoveredSeats)).toEqual(['seat-3']);
    });

    it('syncStudents는 최신 학생 객체로 교체하고 명단에 없는 학생을 뺀다', async () => {
        const store = await loadStore();
        store.setState({
            assignments: { 'seat-1': st(1, '옛이름'), 'seat-2': st(2, '다라') },
            lastAssignments: { 'seat-3': st(1, '옛이름'), 'seat-4': st(9, '없는학생') },
            fixedSeats: { 'seat-1': true, 'seat-2': true },
        });
        store.getState().syncStudents([st(1, '가나', '여'), st('3', '마바')]);
        const s = store.getState();
        expect(s.assignments).toEqual({ 'seat-1': st(1, '가나', '여') });
        expect(s.lastAssignments).toEqual({ 'seat-3': st(1, '가나', '여') });
        expect(s.fixedSeats).toEqual({ 'seat-1': true });
    });

    it('resetLayout 기본 개수: 인수 > studentCount > 30', async () => {
        const store = await loadStore();
        store.getState().resetLayout();
        expect(store.getState().seats).toHaveLength(30);
        store.getState().setStudentCount(24);
        store.getState().resetLayout();
        expect(store.getState().seats).toHaveLength(24);
        store.getState().resetLayout(0);
        expect(store.getState().seats).toHaveLength(24);
        store.getState().resetLayout(10);
        const seats = store.getState().seats;
        expect(seats).toHaveLength(10);
        expect(seats[1]).toEqual({ id: 'seat-2', num: 2, x: 210, y: 100 });
        expect(store.getState().assignments).toEqual({});
    });

    it('selectedSeatId·uncoveredSeats는 저장하지 않는다', async () => {
        const store = await loadStore();
        store.getState().setSelectedSeatId('seat-1');
        store.getState().revealSeat('seat-1');
        store.getState().setStudentCount(5);
        const saved = JSON.parse(ls.getItem('class-seat-storage-v5'));
        expect(saved.version).toBe(5);
        expect(saved.state.studentCount).toBe(5);
        expect('selectedSeatId' in saved.state).toBe(false);
        expect('uncoveredSeats' in saved.state).toBe(false);
    });

    it('clearAllData는 상태를 초기화하고 저장 키를 지운다', async () => {
        const store = await loadStore();
        ls.setItem('classseat_settings', '{"apiUrl":"x"}');
        store.getState().resetLayout(6);
        store.getState().clearAllData();
        expect(store.getState().seats).toEqual([]);
        expect(ls.getItem('classseat_settings')).toBeNull();
        expect(ls.getItem('class-seat-storage-v5')).toBeNull();
    });
});

describe('v4 → v5 이관', () => {
    it('v5가 없으면 v4 값을 복사하고 옵션 기본값을 병합한다', async () => {
        const v4 = {
            state: {
                seats: [{ id: 'seat-1', num: 1, x: 50, y: 100 }],
                assignments: { 'seat-1': st(1, '홍길동') },
                options: { autoGenderMix: true },
                selectedSeatId: 'seat-1',
                uncoveredSeats: { 'seat-1': true },
            },
            version: 0,
        };
        const ls = installLocalStorage({ 'class-seat-storage-v4': JSON.stringify(v4) });
        const store = await loadStore();
        const s = store.getState();
        expect(s.seats).toHaveLength(1);
        expect(s.assignments['seat-1'].name).toBe('홍길동');
        expect(s.options.autoGenderMix).toBe(true);
        expect(s.options.isSoundEnabled).toBe(true);
        expect(s.selectedSeatId).toBeNull();
        expect(s.uncoveredSeats).toEqual({});
        expect(ls.getItem('class-seat-storage-v5')).not.toBeNull();
    });

    it('v5가 이미 있으면 v4로 덮어쓰지 않는다', async () => {
        const v5 = { state: { studentCount: 7 }, version: 5 };
        const v4 = { state: { studentCount: 99 }, version: 0 };
        installLocalStorage({
            'class-seat-storage-v5': JSON.stringify(v5),
            'class-seat-storage-v4': JSON.stringify(v4),
        });
        const store = await loadStore();
        expect(store.getState().studentCount).toBe(7);
    });
});

describe('podiumPosition', () => {
    it('기본값은 top이고 값이 없는 기존 저장본도 top으로 불러온다', async () => {
        installLocalStorage({ 'class-seat-storage-v5': JSON.stringify({ state: { seats: [{ id: 'seat-1', num: 1, x: 1, y: 2 }] }, version: 5 }) });
        const store = await loadStore();
        expect(store.getState().podiumPosition).toBe('top');
        expect(store.getState().seats).toHaveLength(1);
    });

    it('setPodiumPosition은 bottom을 저장하고 이상한 값은 top으로 바꾸며 좌석 좌표는 그대로다', async () => {
        const ls = installLocalStorage();
        const store = await loadStore();
        store.getState().resetLayout(8);
        const before = JSON.stringify(store.getState().seats);
        store.getState().setPodiumPosition('bottom');
        expect(store.getState().podiumPosition).toBe('bottom');
        expect(JSON.stringify(store.getState().seats)).toBe(before);
        expect(JSON.parse(ls.getItem('class-seat-storage-v5')).state.podiumPosition).toBe('bottom');
        store.getState().setPodiumPosition('???');
        expect(store.getState().podiumPosition).toBe('top');
    });

    it('저장된 bottom은 새로 불러와도 유지되고, 깨진 값은 top이 된다', async () => {
        installLocalStorage({ 'class-seat-storage-v5': JSON.stringify({ state: { podiumPosition: 'bottom' }, version: 5 }) });
        expect((await loadStore()).getState().podiumPosition).toBe('bottom');
        installLocalStorage({ 'class-seat-storage-v5': JSON.stringify({ state: { podiumPosition: 42 }, version: 5 }) });
        expect((await loadStore()).getState().podiumPosition).toBe('top');
    });
});
