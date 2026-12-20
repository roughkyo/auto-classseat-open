import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { normalizePodiumPosition } from './lib/viewTransform';

const STORE_KEY = 'class-seat-storage-v5';
const LEGACY_KEY = 'class-seat-storage-v4';
// api.js와 순환 import가 생기지 않도록 같은 값을 여기서 따로 정의한다.
const SETTINGS_KEY = 'classseat_settings';

const DEFAULT_OPTIONS = {
    isCoverEffect: false,
    avoidPrevSeat: false,
    avoidPrevPartner: false,
    autoGenderMix: false,
    isSoundEnabled: true,
};

// v4 저장본이 있고 v5가 없으면 한 번 복사한다(옵션 기본값 병합, 일시 상태 제외).
function migrateLegacyStorage() {
    if (typeof localStorage === 'undefined') return;
    try {
        if (localStorage.getItem(STORE_KEY) !== null) return;
        const raw = localStorage.getItem(LEGACY_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        const state = { ...(parsed && parsed.state ? parsed.state : {}) };
        delete state.selectedSeatId;
        delete state.uncoveredSeats;
        state.options = { ...DEFAULT_OPTIONS, ...(state.options || {}) };
        localStorage.setItem(STORE_KEY, JSON.stringify({ state, version: 5 }));
    } catch (e) {
        console.error('v4 저장본 이관에 실패했습니다.', e);
    }
}
migrateLegacyStorage();

const initialData = () => ({
    seats: [],
    studentCount: 0,
    assignments: {},
    lastAssignments: {},
    fixedSeats: {},
    seatDesignations: {},
    options: { ...DEFAULT_OPTIONS },
    podiumPosition: 'top', // 화면 표시용: 'top' | 'bottom' (좌석 좌표는 바뀌지 않는다)
    uncoveredSeats: {},
    selectedSeatId: null,
});

// 현재 좌석에 없는 키를 배정·고정·지정·공개 상태에서 지운다.
function pruneToSeats(state, seats) {
    const ids = new Set(seats.map((s) => s.id));
    const keep = (obj) => Object.fromEntries(Object.entries(obj || {}).filter(([k]) => ids.has(k)));
    return {
        assignments: keep(state.assignments),
        fixedSeats: keep(state.fixedSeats),
        seatDesignations: keep(state.seatDesignations),
        uncoveredSeats: keep(state.uncoveredSeats),
    };
}

export const useStore = create(
    persist(
        (set, get) => ({
            ...initialData(),

            setSeats: (seats) => set((state) => ({ seats, ...pruneToSeats(state, seats) })),
            setStudentCount: (count) => set({ studentCount: count }),

            // 드래그·불러오기용: lastAssignments를 건드리지 않는다.
            setAssignments: (assignments) => set({ assignments }),

            // 자동 배치 전용: 현재 배치를 직전 배치로 넘기고 새 배치를 적용한다.
            commitArrangement: (assignments) => set((state) => ({
                lastAssignments: Object.keys(state.assignments).length > 0 ? state.assignments : state.lastAssignments,
                assignments,
            })),

            // 최신 학생 명단으로 배정 객체를 교체하고, 명단에 없는 학생은 뺀다.
            syncStudents: (students) => set((state) => {
                const byId = new Map((students || []).map((s) => [String(s.id), s]));
                const refresh = (map) => {
                    const out = {};
                    Object.entries(map || {}).forEach(([sid, st]) => {
                        const latest = st && byId.get(String(st.id));
                        if (latest) out[sid] = latest;
                    });
                    return out;
                };
                const assignments = refresh(state.assignments);
                const fixedSeats = {};
                Object.entries(state.fixedSeats || {}).forEach(([sid, v]) => {
                    if (v && typeof v === 'object') {
                        const latest = byId.get(String(v.id));
                        if (latest) fixedSeats[sid] = latest;
                    } else if (assignments[sid] || !(sid in (state.assignments || {}))) {
                        // 배정이 사라진 좌석의 고정 표시만 지운다
                        fixedSeats[sid] = v;
                    }
                });
                return { assignments, lastAssignments: refresh(state.lastAssignments), fixedSeats };
            }),

            toggleFixedSeat: (seatId) => set((state) => ({
                fixedSeats: { ...state.fixedSeats, [seatId]: !state.fixedSeats[seatId] },
            })),

            toggleDesignation: (seatId, type) => set((state) => ({
                seatDesignations: {
                    ...state.seatDesignations,
                    [seatId]: state.seatDesignations[seatId] === type ? null : type,
                },
            })),

            setOptions: (newOptions) => set((state) => ({
                options: { ...state.options, ...newOptions },
            })),

            setPodiumPosition: (pos) => set({ podiumPosition: normalizePodiumPosition(pos) }),

            revealSeat: (seatId) => set((state) => ({
                uncoveredSeats: { ...state.uncoveredSeats, [seatId]: true },
            })),
            resetUncovered: () => set({ uncoveredSeats: {} }),

            setSelectedSeatId: (id) => set({ selectedSeatId: id }),

            // count가 없거나 0이면 studentCount, 그것도 0이면 30석으로 만든다.
            resetLayout: (count) => {
                const n = count > 0 ? count : (get().studentCount > 0 ? get().studentCount : 30);
                const COLS = n <= 20 ? 4 : (n <= 28 ? 6 : 8);
                const CELL_W = 160;
                const CELL_H = 120;
                const newSeats = [];
                for (let i = 0; i < n; i++) {
                    const r = Math.floor(i / COLS);
                    const c = i % COLS;
                    newSeats.push({
                        id: `seat-${i + 1}`,
                        num: i + 1,
                        x: 50 + c * CELL_W,
                        y: 100 + r * CELL_H,
                    });
                }
                set({
                    seats: newSeats,
                    assignments: {},
                    fixedSeats: {},
                    seatDesignations: {},
                    lastAssignments: {},
                    uncoveredSeats: {},
                });
            },

            // 공용 PC용: 상태를 처음으로 되돌리고 저장된 키(스토어·설정)를 지운다.
            clearAllData: () => {
                set(initialData());
                if (typeof localStorage !== 'undefined') {
                    try {
                        localStorage.removeItem(STORE_KEY);
                        localStorage.removeItem(SETTINGS_KEY);
                    } catch (e) {
                        console.error(e);
                    }
                }
            },
        }),
        {
            name: STORE_KEY,
            version: 5,
            storage: createJSONStorage(() => localStorage),
            partialize: (state) => {
                // eslint-disable-next-line no-unused-vars
                const { selectedSeatId, uncoveredSeats, ...rest } = state;
                return Object.fromEntries(Object.entries(rest).filter(([, v]) => typeof v !== 'function'));
            },
            migrate: (persisted) => {
                const p = persisted || {};
                return { ...p, options: { ...DEFAULT_OPTIONS, ...(p.options || {}) }, podiumPosition: normalizePodiumPosition(p.podiumPosition) };
            },
            merge: (persisted, current) => ({
                ...current,
                ...(persisted || {}),
                podiumPosition: normalizePodiumPosition(persisted && persisted.podiumPosition),
                options: { ...current.options, ...((persisted && persisted.options) || {}) },
            }),
        }
    )
);
