// 독립 구현 검사기: seatSolver의 코드를 전혀 쓰지 않고 좌석 좌표만으로 배치를 다시 채점한다.
// 지오메트리(문서 §5): 행 = 서로 다른 y를 정렬해 앞 행 시작과 40 넘게 벌어지면 새 행,
// 짝 = dx<170 && dy<50, 인접 = 짝 || (dx<50 && dy<130).
// 가중치는 명세 §2 표를 그대로 옮겼다.

export const REF_TIER_COUNT = 6;

/** 좌석 → 행 번호(0부터), 마지막 행 번호 */
export function refRows(seats) {
    const ys = [...new Set(seats.map((s) => s.y))].sort((a, b) => a - b);
    const starts = [];
    for (const y of ys) {
        if (starts.length === 0 || y - starts[starts.length - 1] > 40) starts.push(y);
    }
    const rowOf = {};
    for (const s of seats) {
        let bestIdx = 0;
        for (let i = 1; i < starts.length; i++) {
            if (Math.abs(s.y - starts[i]) < Math.abs(s.y - starts[bestIdx])) bestIdx = i;
        }
        rowOf[s.id] = bestIdx;
    }
    return { rowOf, lastRow: Math.max(0, starts.length - 1) };
}

export function refIsPartner(a, b) {
    return Math.abs(a.x - b.x) < 170 && Math.abs(a.y - b.y) < 50;
}

export function refIsAdjacent(a, b) {
    return refIsPartner(a, b) || (Math.abs(a.x - b.x) < 50 && Math.abs(a.y - b.y) < 130);
}

const pairKey = (names) => [...names].sort().join('+');
const PAIR_TYPES = ['AVOID_PAIR', 'FORCE_PAIR', 'SAME_GENDER_PAIR', 'PREV_PARTNER'];

/** 위반 한 건의 비교용 키: 종류|학생 */
export function violationKey(v) {
    const students = PAIR_TYPES.includes(v.type) ? pairKey(v.students) : v.students.join('+');
    return `${v.type}|${students}`;
}

/**
 * @param {object} p
 * @param {object[]} p.seats        [{id,x,y}]
 * @param {object} p.assignments    { seatId: student }
 * @param {object[]} [p.items]      buildRules가 돌려준 정리된 규칙 [{type,tier,names}]
 * @param {object} [p.designations] { seatId: '남'|'여' }
 * @param {object} [p.lastAssignments]
 * @param {object} [p.options]
 * @returns {{vector:number[], violations:{type:string,tier:number,students:string[]}[]}}
 *   violations에는 T5(안내 목록에 넣지 않는 항목)를 넣지 않는다.
 */
export function checkArrangement({ seats, assignments, items = [], designations = {}, lastAssignments = {}, options = {} }) {
    const seatById = new Map(seats.map((s) => [s.id, s]));
    const { rowOf, lastRow } = refRows(seats);
    const vector = new Array(REF_TIER_COUNT).fill(0);
    const violations = [];
    const add = (type, tier, w, students) => {
        vector[tier] += w;
        if (tier <= 4) violations.push({ type, tier, students });
    };

    // 앉은 학생 목록 [{sid, st}]
    const seated = Object.entries(assignments)
        .filter(([sid, st]) => st && seatById.has(sid))
        .map(([sid, st]) => ({ sid, st }));

    // T0 지정석
    for (const { sid, st } of seated) {
        const des = designations[sid];
        if (des && des !== st.gender) add('DESIGNATION', 0, 1, [st.name]);
    }

    // 이름 규칙 (학생마다 따로 센다)
    for (const it of items) {
        if (it.type === 'AVOID_PAIR' || it.type === 'FORCE_PAIR') continue;
        for (const { sid, st } of seated) {
            if (st.name !== it.names[0]) continue;
            const row = rowOf[sid];
            if (it.type === 'FORCE_FIRST' && row !== 0) add(it.type, it.tier, 3, [st.name]);
            if (it.type === 'FORCE_FRONT' && row > 1) add(it.type, it.tier, 2, [st.name]);
            if (it.type === 'NO_BACK' && lastRow >= 1 && row === lastRow) add(it.type, it.tier, 2, [st.name]);
            if (it.type === 'PREFER_BACK' && lastRow >= 2 && row < lastRow - 1) add(it.type, it.tier, 1, [st.name]);
        }
    }

    // 쌍 규칙: 같은 이름 학생이 여럿이면 가장 좋은 조합으로 판단
    for (const it of items) {
        if (it.type !== 'AVOID_PAIR' && it.type !== 'FORCE_PAIR') continue;
        const as = seated.filter(({ st }) => st.name === it.names[0]);
        const bs = seated.filter(({ st }) => st.name === it.names[1]);
        if (as.length === 0 || bs.length === 0) continue;
        if (it.type === 'AVOID_PAIR') {
            const hit = as.some((a) => bs.some((b) => refIsAdjacent(seatById.get(a.sid), seatById.get(b.sid))));
            if (hit) add('AVOID_PAIR', it.tier, 1, it.names);
        } else {
            let w = 2;
            for (const a of as) {
                for (const b of bs) {
                    const sa = seatById.get(a.sid);
                    const sb = seatById.get(b.sid);
                    if (refIsPartner(sa, sb)) w = 0;
                    else if (refIsAdjacent(sa, sb)) w = Math.min(w, 1);
                }
            }
            if (w > 0) add('FORCE_PAIR', it.tier, w, it.names);
        }
    }

    // T4 옵션 중 학생 단위: 이전 자리
    if (options.avoidPrevSeat) {
        const prevSeat = new Map();
        for (const [sid, st] of Object.entries(lastAssignments)) if (st) prevSeat.set(String(st.id), sid);
        for (const { sid, st } of seated) {
            if (prevSeat.get(String(st.id)) === sid) add('PREV_SEAT', 4, 1, [st.name]);
        }
    }

    // 좌석 쌍 단위: 자동 남녀, 이전 짝
    const prevPartners = new Set();
    const lastEntries = Object.entries(lastAssignments).filter(([sid, st]) => st && seatById.has(sid));
    for (let i = 0; i < lastEntries.length; i++) {
        for (let j = i + 1; j < lastEntries.length; j++) {
            const [sa, a] = lastEntries[i];
            const [sb, b] = lastEntries[j];
            if (refIsPartner(seatById.get(sa), seatById.get(sb))) prevPartners.add(pairKey([String(a.id), String(b.id)]));
        }
    }
    for (let i = 0; i < seated.length; i++) {
        for (let j = i + 1; j < seated.length; j++) {
            const A = seated[i];
            const B = seated[j];
            const sa = seatById.get(A.sid);
            const sb = seatById.get(B.sid);
            if (!refIsAdjacent(sa, sb)) continue;
            const partner = refIsPartner(sa, sb);
            if (options.autoGenderMix && A.st.gender && A.st.gender === B.st.gender) {
                if (partner) add('SAME_GENDER_PAIR', 4, 2, [A.st.name, B.st.name]);
                else add('SAME_GENDER_NEAR', 5, 1, [A.st.name, B.st.name]);
            }
            if (options.avoidPrevPartner && partner && prevPartners.has(pairKey([String(A.st.id), String(B.st.id)]))) {
                add('PREV_PARTNER', 4, 1, [A.st.name, B.st.name]);
            }
        }
    }

    return { vector, violations };
}

/** 사전식 비교(독립 구현): a가 더 좋으면 음수 */
export function refCompare(a, b) {
    for (let i = 0; i < REF_TIER_COUNT; i++) {
        if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
    }
    return 0;
}
