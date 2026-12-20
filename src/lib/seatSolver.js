// 자리 배치 알고리즘(순수 함수). React·브라우저 API에 의존하지 않는다.
// 탐욕 배치를 여러 번 시도해 가장 벌점이 낮은 해를 고르고, 마지막에 두 좌석 교환으로 다듬는다.

export const PENALTY = {
    FORCE_FIRST: 100,
    FORCE_FRONT: 60,
    NO_BACK: 60,
    PREFER_BACK: 20,
    AVOID_PAIR: 250,
    FORCE_PAIR: 200,
    SAME_GENDER_PAIR: 300,
    SAME_GENDER_NEAR: 15,
    PREV_SEAT: 40,
    PREV_PARTNER: 40,
    DESIGNATION: 500,
};

const LOCAL_SEARCH_ITERATIONS = 2000;

/** 좌석 좌표로 행 번호·인접·짝 관계를 미리 계산한다. */
export function buildGeometry(seats) {
    const list = Array.isArray(seats) ? seats.filter(Boolean) : [];
    const seatMap = {};
    list.forEach((s) => { seatMap[s.id] = s; });

    // 행 기준 y값: 앞 행 기준과 40px 넘게 차이 나면 새 행
    const ys = [...new Set(list.map((s) => s.y))].sort((a, b) => a - b);
    const rowYs = [];
    ys.forEach((y) => {
        if (rowYs.length === 0 || y - rowYs[rowYs.length - 1] > 40) rowYs.push(y);
    });

    const rowOf = {};
    list.forEach((s) => {
        let best = 0;
        let diff = Infinity;
        rowYs.forEach((ry, i) => {
            const d = Math.abs(s.y - ry);
            if (d < diff) { diff = d; best = i; }
        });
        rowOf[s.id] = best;
    });

    const adjacent = {};
    const partner = {};
    list.forEach((s) => { adjacent[s.id] = new Set(); partner[s.id] = new Set(); });
    for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
            const a = list[i];
            const b = list[j];
            const dx = Math.abs(a.x - b.x);
            const dy = Math.abs(a.y - b.y);
            const isPartner = dx < 170 && dy < 50;
            const isAdj = isPartner || (dx < 50 && dy < 130);
            if (isAdj) { adjacent[a.id].add(b.id); adjacent[b.id].add(a.id); }
            if (isPartner) { partner[a.id].add(b.id); partner[b.id].add(a.id); }
        }
    }

    return { seatMap, rowOf, lastRow: Math.max(0, rowYs.length - 1), adjacent, partner };
}

function toSet(list) {
    return new Set((list || []).map((v) => String(v ?? '').trim()).filter(Boolean));
}

function cleanPairs(list) {
    return (list || [])
        .map((p) => (Array.isArray(p) ? p.map((n) => String(n ?? '').trim()) : []))
        .filter((p) => p.length >= 2 && p[0] && p[1]);
}

/** 채점에 필요한 값을 한 번만 계산해 둔다. */
function makeContext({ seats, rules, designations, lastAssignments, options }) {
    const geo = buildGeometry(seats);
    const r = rules || {};
    const last = lastAssignments || {};

    const prevSeatOf = {};
    Object.entries(last).forEach(([sid, st]) => {
        if (st && st.id !== undefined) prevSeatOf[String(st.id)] = sid;
    });
    const prevPartnerKeys = new Set();
    Object.entries(last).forEach(([sid, st]) => {
        if (!st || !geo.partner[sid]) return;
        geo.partner[sid].forEach((tid) => {
            const other = last[tid];
            if (other && sid < tid) {
                prevPartnerKeys.add([String(st.id), String(other.id)].sort().join('\u0000'));
            }
        });
    });

    return {
        ready: true,
        geo,
        first: toSet(r.forceFirstRow),
        front: toSet(r.forceFrontRow),
        noBack: toSet(r.noBackRow),
        preferBack: toSet(r.preferBackRow),
        avoidPairs: cleanPairs(r.avoidPairs),
        forcePairs: cleanPairs(r.forcePairs),
        designations: designations || {},
        options: options || {},
        prevSeatOf,
        prevPartnerKeys,
    };
}

function anyAdjacent(seatsA, seatsB, adjacent) {
    for (const a of seatsA) {
        for (const b of seatsB) {
            if (adjacent[a] && adjacent[a].has(b)) return true;
        }
    }
    return false;
}

/** 배치 하나의 벌점 합과 지키지 못한 조건 목록 */
export function scoreArrangement(assignments, ctx) {
    const c = ctx && ctx.ready ? ctx : makeContext(ctx || {});
    const { geo, options } = c;
    const unmet = [];
    let total = 0;
    const add = (type, seatIds, penalty, report = true) => {
        total += penalty;
        if (report) unmet.push({ type, seatIds });
    };

    const nameSeats = {};
    const entries = Object.entries(assignments || {}).filter(([sid, st]) => st && geo.seatMap[sid]);
    entries.forEach(([sid, st]) => {
        (nameSeats[st.name] = nameSeats[st.name] || []).push(sid);
    });

    for (const [sid, st] of entries) {
        const row = geo.rowOf[sid];
        if (c.first.has(st.name) && row !== 0) add('FORCE_FIRST', [sid], PENALTY.FORCE_FIRST);
        if (c.front.has(st.name) && row > 1) add('FORCE_FRONT', [sid], PENALTY.FORCE_FRONT);
        if (c.noBack.has(st.name) && geo.lastRow >= 1 && row === geo.lastRow) add('NO_BACK', [sid], PENALTY.NO_BACK);
        if (c.preferBack.has(st.name) && geo.lastRow >= 2 && row < geo.lastRow - 1) add('PREFER_BACK', [sid], PENALTY.PREFER_BACK);

        const des = c.designations[sid];
        if (des && des !== st.gender) add('DESIGNATION', [sid], PENALTY.DESIGNATION);

        if (options.avoidPrevSeat && c.prevSeatOf[String(st.id)] === sid) add('PREV_SEAT', [sid], PENALTY.PREV_SEAT);
    }

    // 앙숙·단짝(이름 기준)
    for (const [a, b] of c.avoidPairs) {
        if (nameSeats[a] && nameSeats[b] && anyAdjacent(nameSeats[a], nameSeats[b], geo.adjacent)) {
            add('AVOID_PAIR', [...nameSeats[a], ...nameSeats[b]], PENALTY.AVOID_PAIR);
        }
    }
    for (const [a, b] of c.forcePairs) {
        if (nameSeats[a] && nameSeats[b] && !anyAdjacent(nameSeats[a], nameSeats[b], geo.adjacent)) {
            add('FORCE_PAIR', [...nameSeats[a], ...nameSeats[b]], PENALTY.FORCE_PAIR);
        }
    }

    // 인접한 두 좌석 단위 규칙(성별 섞기, 직전 짝 반복)
    if (options.autoGenderMix || options.avoidPrevPartner) {
        for (const [sid, st] of entries) {
            geo.adjacent[sid].forEach((tid) => {
                if (sid >= tid) return;
                const other = assignments[tid];
                if (!other) return;
                const isPartner = geo.partner[sid].has(tid);
                if (options.autoGenderMix && st.gender && st.gender === other.gender) {
                    if (isPartner) add('SAME_GENDER_PAIR', [sid, tid], PENALTY.SAME_GENDER_PAIR);
                    else add('SAME_GENDER_NEAR', [sid, tid], PENALTY.SAME_GENDER_NEAR, false);
                }
                if (options.avoidPrevPartner && isPartner
                    && c.prevPartnerKeys.has([String(st.id), String(other.id)].sort().join('\u0000'))) {
                    add('PREV_PARTNER', [sid, tid], PENALTY.PREV_PARTNER);
                }
            });
        }
    }

    return { total, unmet };
}

function shuffle(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

/**
 * 자리 배치를 계산한다. 예외를 던지지 않는다.
 * @returns {{assignments: object, unplaced: object[], score: number, unmet: object[]}}
 */
export function solveArrangement(input) {
    try {
        return solveInner(input || {});
    } catch (e) {
        console.error(e);
        const inp = input || {};
        return {
            assignments: { ...(inp.fixedAssignments || {}) },
            unplaced: Array.isArray(inp.students) ? inp.students : [],
            score: 0,
            unmet: [],
        };
    }
}

function solveInner(input) {
    const {
        students: rawStudents,
        seats: rawSeats,
        fixedAssignments = {},
        rules = {},
        designations = {},
        lastAssignments = {},
        options = {},
        maxAttempts = 3000,
        rng = Math.random,
    } = input;

    const students = Array.isArray(rawStudents) ? rawStudents.filter(Boolean) : [];
    const seats = Array.isArray(rawSeats) ? rawSeats.filter(Boolean) : [];
    const ctx = makeContext({ seats, rules, designations, lastAssignments, options });
    const geo = ctx.geo;

    // 좌석에 없는 seatId의 고정 배정은 무시
    const fixed = {};
    Object.entries(fixedAssignments || {}).forEach(([sid, st]) => {
        if (st && geo.seatMap[sid]) fixed[sid] = st;
    });
    const fixedIds = new Set(Object.values(fixed).map((st) => String(st.id)));
    const candidates = students.filter((st) => !fixedIds.has(String(st.id)));

    if (candidates.length === 0 || seats.length === 0) {
        const sc = scoreArrangement(fixed, ctx);
        return { assignments: { ...fixed }, unplaced: candidates, score: sc.total, unmet: sc.unmet };
    }

    const freeSeats = seats.map((s) => s.id).filter((sid) => !fixed[sid]);

    // 학생별 가중치(제약이 많은 학생을 먼저 앉힌다)
    const inPair = new Set();
    [...ctx.avoidPairs, ...ctx.forcePairs].forEach(([a, b]) => { inPair.add(a); inPair.add(b); });
    const weightOf = (st) => {
        let w = 0;
        if (ctx.first.has(st.name)) w += 100;
        if (ctx.front.has(st.name)) w += 50;
        if (ctx.noBack.has(st.name)) w += 30;
        if (inPair.has(st.name)) w += 20;
        return w;
    };
    const sortByWeight = (list) => {
        const keyed = list.map((st) => ({ st, w: weightOf(st), r: rng() }));
        keyed.sort((x, y) => y.w - x.w || x.r - y.r);
        return keyed.map((k) => k.st);
    };

    // 용량 처리: 좌석이 모자라면 가중치가 높은 학생부터 앉힌다
    let seated = candidates;
    let unplaced = [];
    if (freeSeats.length < candidates.length) {
        const sorted = sortByWeight(candidates);
        seated = sorted.slice(0, freeSeats.length);
        unplaced = sorted.slice(freeSeats.length);
    }

    const avoidOf = {};
    const forceOf = {};
    const link = (map, a, b) => {
        (map[a] = map[a] || new Set()).add(b);
        (map[b] = map[b] || new Set()).add(a);
    };
    ctx.avoidPairs.forEach(([a, b]) => link(avoidOf, a, b));
    ctx.forcePairs.forEach(([a, b]) => link(forceOf, a, b));

    const attempts = Math.max(1, Math.floor(maxAttempts));
    let best = null;
    let bestScore = Infinity;

    for (let attempt = 0; attempt < attempts; attempt++) {
        const useRowRules = attempt < attempts * 0.7;
        const useGenderMix = options.autoGenderMix && attempt < attempts * 0.8;
        const usePairRules = attempt < attempts * 0.9;

        const cur = { ...fixed };
        const nameSeat = {};
        Object.entries(cur).forEach(([sid, st]) => { (nameSeat[st.name] = nameSeat[st.name] || []).push(sid); });
        const remaining = shuffle([...freeSeats], rng);

        const order = sortByWeight(seated);
        for (const st of order) {
            const okSeat = (sid, strict) => {
                const des = designations[sid];
                if (des && des !== st.gender) return false;
                if (!strict) return true;
                const row = geo.rowOf[sid];
                if (useGenderMix && st.gender) {
                    for (const p of geo.partner[sid]) {
                        if (cur[p] && cur[p].gender === st.gender) return false;
                    }
                }
                if (useRowRules) {
                    if (ctx.first.has(st.name) && row !== 0) return false;
                    if (ctx.front.has(st.name) && row > 1) return false;
                    if (ctx.noBack.has(st.name) && geo.lastRow >= 1 && row === geo.lastRow) return false;
                }
                if (usePairRules && avoidOf[st.name]) {
                    for (const other of avoidOf[st.name]) {
                        for (const os of nameSeat[other] || []) {
                            if (geo.adjacent[sid].has(os)) return false;
                        }
                    }
                }
                return true;
            };

            let idx = -1;
            // 단짝이 이미 앉아 있으면 그 옆자리를 먼저 찾는다
            if (usePairRules && forceOf[st.name]) {
                idx = remaining.findIndex((sid) => {
                    if (!okSeat(sid, true)) return false;
                    for (const other of forceOf[st.name]) {
                        for (const os of nameSeat[other] || []) {
                            if (geo.adjacent[sid].has(os)) return true;
                        }
                    }
                    return false;
                });
            }
            if (idx === -1) idx = remaining.findIndex((sid) => okSeat(sid, true));
            if (idx === -1) idx = remaining.findIndex((sid) => okSeat(sid, false));
            if (idx === -1) idx = 0; // 지정 위반 벌점을 감수하고 아무 좌석에나 앉힌다

            const sid = remaining.splice(idx, 1)[0];
            cur[sid] = st;
            (nameSeat[st.name] = nameSeat[st.name] || []).push(sid);
        }

        const sc = scoreArrangement(cur, ctx).total;
        if (sc < bestScore) {
            bestScore = sc;
            best = cur;
            if (sc === 0) break;
        }
    }

    // 국소 개선: 두 좌석(빈 좌석 포함)을 바꿔 점수가 내려갈 때만 받아들인다
    if (best && bestScore > 0 && freeSeats.length >= 2) {
        for (let i = 0; i < LOCAL_SEARCH_ITERATIONS && bestScore > 0; i++) {
            const a = freeSeats[Math.floor(rng() * freeSeats.length)];
            const b = freeSeats[Math.floor(rng() * freeSeats.length)];
            if (a === b || (!best[a] && !best[b])) continue;
            const sa = best[a];
            const sb = best[b];
            if (sb) best[a] = sb; else delete best[a];
            if (sa) best[b] = sa; else delete best[b];
            const sc = scoreArrangement(best, ctx).total;
            if (sc < bestScore) {
                bestScore = sc;
            } else {
                if (sa) best[a] = sa; else delete best[a];
                if (sb) best[b] = sb; else delete best[b];
            }
        }
    }

    const finalScore = scoreArrangement(best, ctx);
    return { assignments: best, unplaced, score: finalScore.total, unmet: finalScore.unmet };
}
