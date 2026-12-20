// 자리 배치 알고리즘(순수 함수). React·브라우저 API에 의존하지 않는다.
// 우선순위 명세(docs/07_배치규칙_우선순위_명세.md)에 따라 점수를 '단계별 벡터'로 두고 사전식으로 비교한다.
// 탐욕 배치를 여러 번 시도해 가장 좋은 해를 고르고, 두 좌석 교환으로 다듬는다.

import { ruleTier } from './noteParser.js';

/** 단계 이름: T0 교사 지정 · T1 짝 금지 · T2 hidden 자리/짝 요청 · T3 특이사항 · T4 화면 옵션 · T5 미세 조정 */
export const TIER_LABEL = ['교사 지정', '짝 금지', '자리 요청', '특이사항', '옵션', '미세 조정'];

/** 단계 안에서의 위반 가중치 */
export const WEIGHT = {
    DESIGNATION: 1,
    AVOID_PAIR: 1,
    FORCE_FIRST: 3,
    FORCE_FRONT: 2,
    NO_BACK: 2,
    PREFER_BACK: 1,
    FORCE_PAIR_ADJACENT_ONLY: 1,
    FORCE_PAIR_APART: 2,
    SAME_GENDER_PAIR: 2,
    PREV_SEAT: 1,
    PREV_PARTNER: 1,
    SAME_GENDER_NEAR: 1,
};

const TIER_SCALE = [1e10, 1e8, 1e6, 1e4, 1e2, 1];
const ZERO = () => [0, 0, 0, 0, 0, 0];

/** 사전식 비교: a가 더 좋으면(위반이 적으면) 음수, 같으면 0, 나쁘면 양수 */
export function compareScore(a, b) {
    const n = Math.max(a?.length || 0, b?.length || 0);
    for (let i = 0; i < n; i++) {
        const d = (a?.[i] || 0) - (b?.[i] || 0);
        if (d !== 0) return d < 0 ? -1 : 1;
    }
    return 0;
}

/** 호환용 가중합 점수(비교에는 쓰지 않는다) */
export function weightedScore(vec) {
    return (vec || []).reduce((s, v, i) => s + v * (TIER_SCALE[i] ?? 1), 0);
}

const isZero = (v) => v.every((x) => x === 0);

const LOCAL_SEARCH_MIN_ITERATIONS = 2000;
const LOCAL_SEARCH_PER_STUDENT = 80;
const PLATEAU_RATE = 0.15;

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

// ── 규칙 정리 ─────────────────────────────────────────────

const cleanName = (v) => String(v ?? '').trim();

/** rules.items가 있으면 그대로, 없으면 예전 모양(avoidPairs 등 배열)에서 만든다. */
function normalizeItems(r) {
    const out = [];
    const push = (type, source, names, tier) => {
        const ns = names.map(cleanName).filter(Boolean);
        const isPair = type === 'AVOID_PAIR' || type === 'FORCE_PAIR';
        if (isPair ? (ns.length !== 2 || ns[0] === ns[1]) : ns.length !== 1) return;
        out.push({ type, source, names: ns, tier: tier ?? ruleTier(type, source) });
    };
    if (Array.isArray(r.items)) {
        r.items.forEach((it) => {
            if (it && it.type && Array.isArray(it.names)) push(it.type, it.source === 'note' ? 'note' : 'hidden', it.names, it.tier);
        });
        return out;
    }
    const pairs = (list) => (list || []).map((p) => (Array.isArray(p) ? p : []));
    pairs(r.avoidPairs).forEach((p) => push('AVOID_PAIR', 'hidden', p.slice(0, 2)));
    pairs(r.forcePairs).forEach((p) => push('FORCE_PAIR', 'hidden', p.slice(0, 2)));
    [['noBackRow', 'NO_BACK'], ['forceFrontRow', 'FORCE_FRONT'], ['forceFirstRow', 'FORCE_FIRST']].forEach(([key, type]) => {
        [...new Set((r[key] || []).map(cleanName).filter(Boolean))].forEach((n) => push(type, 'hidden', [n]));
    });
    [...new Set((r.preferBackRow || []).map(cleanName).filter(Boolean))].forEach((n) => push('PREFER_BACK', 'note', [n]));
    return out;
}

/** 채점에 필요한 값을 한 번만 계산해 둔다. */
function makeContext({ seats, rules, designations, lastAssignments, options }) {
    const geo = buildGeometry(seats);
    const r = rules || {};
    const last = lastAssignments || {};
    const items = normalizeItems(r);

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

    const byName = new Map();
    const pairItems = [];
    const first = new Set();
    const front = new Set();
    const noBack = new Set();
    const avoidOf = {};
    const forceOf = {};
    const link = (map, a, b) => {
        (map[a] = map[a] || new Set()).add(b);
        (map[b] = map[b] || new Set()).add(a);
    };
    const tierOfName = {}; // 이름 → 가장 높은 단계(숫자가 작을수록 높다)
    items.forEach((it) => {
        it.names.forEach((n) => { tierOfName[n] = Math.min(tierOfName[n] ?? 9, it.tier); });
        if (it.type === 'AVOID_PAIR') { pairItems.push(it); link(avoidOf, it.names[0], it.names[1]); return; }
        if (it.type === 'FORCE_PAIR') { pairItems.push(it); link(forceOf, it.names[0], it.names[1]); return; }
        if (!byName.has(it.names[0])) byName.set(it.names[0], []);
        byName.get(it.names[0]).push(it);
        if (it.type === 'FORCE_FIRST') first.add(it.names[0]);
        if (it.type === 'FORCE_FRONT') front.add(it.names[0]);
        if (it.type === 'NO_BACK') noBack.add(it.names[0]);
    });

    return {
        ready: true,
        geo,
        items,
        byName,
        pairItems,
        first,
        front,
        noBack,
        avoidOf,
        forceOf,
        tierOfName,
        designations: designations || {},
        options: options || {},
        prevSeatOf,
        prevPartnerKeys,
        conflicts: Array.isArray(r.conflicts) ? r.conflicts : [],
        warnings: Array.isArray(r.warnings) ? r.warnings : [],
    };
}

// ── 채점 ────────────────────────────────────────────────

const rowText = (row) => `${row + 1}줄`;

/**
 * 배치 하나를 채점한다. detail이 true면 지킨/못 지킨 요청 목록(한국어 사유 포함)도 만든다.
 * 채점 규칙은 이 함수 하나뿐이라 탐색 중 점수와 결과 안내가 어긋나지 않는다.
 */
function evaluate(assignments, c, detail) {
    const { geo, options } = c;
    const vec = ZERO();
    const unmet = detail ? [] : null;
    const satisfied = detail ? [] : null;
    const emit = (list, type, tier, source, students, seatIds, reason) => {
        list.push({ type, tier, source, students, seatIds, reason });
    };

    const nameSeats = new Map();
    const entries = [];
    for (const sid in assignments) {
        const st = assignments[sid];
        if (!st || !geo.seatMap[sid]) continue;
        entries.push(sid);
        const arr = nameSeats.get(st.name);
        if (arr) arr.push(sid); else nameSeats.set(st.name, [sid]);
    }

    let genderPairBad = 0;
    let prevSeatBad = 0;
    let prevPartnerBad = 0;
    let seatedCount = 0;

    for (const sid of entries) {
        const st = assignments[sid];
        const row = geo.rowOf[sid];
        seatedCount++;

        // T0: 교사가 정한 남/여 좌석
        const des = c.designations[sid];
        if (des) {
            if (des !== st.gender) {
                vec[0] += WEIGHT.DESIGNATION;
                if (detail) emit(unmet, 'DESIGNATION', 0, 'designation', [st.name], [sid],
                    `${st.name}: ${des}학생석 지정인데 ${st.gender ? `${st.gender}학생` : '성별 정보가 없는 학생'}이 앉았어요`);
            } else if (detail) {
                emit(satisfied, 'DESIGNATION', 0, 'designation', [st.name], [sid], `${st.name}: ${des}학생석 지정을 지켰어요`);
            }
        }

        // T2/T3: 이름에 걸린 자리 규칙
        const rs = c.byName.get(st.name);
        if (rs) {
            for (const it of rs) {
                let bad;
                let w;
                let badText;
                let okText;
                if (it.type === 'FORCE_FIRST') {
                    bad = row !== 0; w = WEIGHT.FORCE_FIRST;
                    badText = `${st.name} 맨 앞줄 요청: ${rowText(row)}에 앉았어요`;
                    okText = `${st.name} 맨 앞줄 요청: 1줄에 앉았어요`;
                } else if (it.type === 'FORCE_FRONT') {
                    bad = row > 1; w = WEIGHT.FORCE_FRONT;
                    badText = `${st.name} 1~2줄 요청: ${rowText(row)}에 앉았어요`;
                    okText = `${st.name} 1~2줄 요청: ${rowText(row)}에 앉았어요`;
                } else if (it.type === 'NO_BACK') {
                    bad = geo.lastRow >= 1 && row === geo.lastRow; w = WEIGHT.NO_BACK;
                    badText = `${st.name} 뒷줄 금지: 맨 뒷줄(${rowText(row)})에 앉았어요`;
                    okText = `${st.name} 뒷줄 금지: ${rowText(row)}에 앉았어요`;
                } else if (it.type === 'PREFER_BACK') {
                    bad = geo.lastRow >= 2 && row < geo.lastRow - 1; w = WEIGHT.PREFER_BACK;
                    badText = `${st.name} 뒷자리 희망: ${rowText(row)}에 앉아 뒤 2줄이 아니에요`;
                    okText = `${st.name} 뒷자리 희망: ${rowText(row)}에 앉았어요`;
                } else continue;
                if (bad) {
                    vec[it.tier] += w;
                    if (detail) emit(unmet, it.type, it.tier, it.source, [st.name], [sid], badText);
                } else if (detail) {
                    emit(satisfied, it.type, it.tier, it.source, [st.name], [sid], okText);
                }
            }
        }

        // T4: 직전 좌석 반복
        if (options.avoidPrevSeat) {
            if (c.prevSeatOf[String(st.id)] === sid) {
                vec[4] += WEIGHT.PREV_SEAT; prevSeatBad++;
                if (detail) emit(unmet, 'PREV_SEAT', 4, 'option', [st.name], [sid], `${st.name} 이전 자리 피하기: 지난번과 같은 자리에 앉았어요`);
            }
        }
    }

    // T1·T2·T3: 이름 쌍 규칙
    for (const it of c.pairItems) {
        const sa = nameSeats.get(it.names[0]);
        const sb = nameSeats.get(it.names[1]);
        if (!sa || !sb) continue;
        const both = [...sa, ...sb];
        const label = it.names.join('·');
        if (it.type === 'AVOID_PAIR') {
            let hit = null;
            let hitPartner = false;
            for (const a of sa) {
                for (const b of sb) {
                    if (geo.adjacent[a] && geo.adjacent[a].has(b)) {
                        const isP = geo.partner[a].has(b);
                        if (!hit || (isP && !hitPartner)) { hit = [a, b]; hitPartner = isP; }
                    }
                }
            }
            if (hit) {
                vec[it.tier] += WEIGHT.AVOID_PAIR;
                if (detail) emit(unmet, 'AVOID_PAIR', it.tier, it.source, it.names, hit,
                    `${label} 짝 금지: ${hitPartner ? '짝으로 앉았어요' : '앞뒤·옆자리로 가까이 앉았어요'}`);
            } else if (detail) {
                emit(satisfied, 'AVOID_PAIR', it.tier, it.source, it.names, both, `${label} 짝 금지: 떨어져 앉았어요`);
            }
        } else {
            let best = WEIGHT.FORCE_PAIR_APART;
            let seatIds = both;
            for (const a of sa) {
                for (const b of sb) {
                    const w = geo.partner[a] && geo.partner[a].has(b) ? 0
                        : (geo.adjacent[a] && geo.adjacent[a].has(b) ? WEIGHT.FORCE_PAIR_ADJACENT_ONLY : WEIGHT.FORCE_PAIR_APART);
                    if (w < best) { best = w; seatIds = [a, b]; }
                }
            }
            if (best === 0) {
                if (detail) emit(satisfied, 'FORCE_PAIR', it.tier, it.source, it.names, seatIds, `${label} 짝 희망: 짝으로 앉았어요`);
            } else {
                vec[it.tier] += best;
                if (detail) emit(unmet, 'FORCE_PAIR', it.tier, it.source, it.names, seatIds,
                    best === WEIGHT.FORCE_PAIR_ADJACENT_ONLY
                        ? `${label} 짝 희망: 짝이 되지 못하고 앞뒤 자리`
                        : `${label} 짝 희망: 서로 떨어져 앉았어요`);
            }
        }
    }

    // T4·T5: 인접한 두 좌석 단위 규칙(성별 섞기, 직전 짝 반복)
    if (options.autoGenderMix || options.avoidPrevPartner) {
        for (const sid of entries) {
            const st = assignments[sid];
            for (const tid of geo.adjacent[sid]) {
                if (sid >= tid) continue;
                const other = assignments[tid];
                if (!other) continue;
                const isPartner = geo.partner[sid].has(tid);
                if (options.autoGenderMix && st.gender && st.gender === other.gender) {
                    if (isPartner) {
                        vec[4] += WEIGHT.SAME_GENDER_PAIR; genderPairBad++;
                        if (detail) emit(unmet, 'SAME_GENDER_PAIR', 4, 'option', [st.name, other.name], [sid, tid],
                            `${st.name}·${other.name} 자동 남녀: 같은 성별(${st.gender})이 짝이에요`);
                    } else {
                        vec[5] += WEIGHT.SAME_GENDER_NEAR;
                    }
                }
                if (options.avoidPrevPartner && isPartner
                    && c.prevPartnerKeys.has([String(st.id), String(other.id)].sort().join('\u0000'))) {
                    vec[4] += WEIGHT.PREV_PARTNER; prevPartnerBad++;
                    if (detail) emit(unmet, 'PREV_PARTNER', 4, 'option', [st.name, other.name], [sid, tid],
                        `${st.name}·${other.name} 이전 짝 피하기: 지난번에도 짝이었어요`);
                }
            }
        }
    }

    if (detail) {
        if (seatedCount > 0) {
            const optionOk = (flag, bad, type, text) => {
                if (flag && bad === 0) emit(satisfied, type, 4, 'option', [], [], text);
            };
            optionOk(options.autoGenderMix, genderPairBad, 'SAME_GENDER_PAIR', '자동 남녀: 같은 성별 짝이 없어요');
            optionOk(options.avoidPrevSeat, prevSeatBad, 'PREV_SEAT', '이전 자리 피하기: 지난번과 같은 자리에 앉은 학생이 없어요');
            optionOk(options.avoidPrevPartner, prevPartnerBad, 'PREV_PARTNER', '이전 짝 피하기: 지난번과 같은 짝이 없어요');
        }
        const order = (a, b) => a.tier - b.tier || a.type.localeCompare(b.type) || a.students.join(',').localeCompare(b.students.join(','));
        unmet.sort(order);
        satisfied.sort(order);
    }

    return { vec, unmet, satisfied };
}

/**
 * 배치 하나의 점수와 지키지 못한 조건 목록.
 * @returns {{total:number, vector:number[], unmet:object[], satisfied:object[]}}
 */
export function scoreArrangement(assignments, ctx) {
    const c = ctx && ctx.ready ? ctx : makeContext(ctx || {});
    const ev = evaluate(assignments || {}, c, true);
    return { total: weightedScore(ev.vec), vector: ev.vec, unmet: ev.unmet, satisfied: ev.satisfied };
}

// ── 탐색 ────────────────────────────────────────────────

function shuffle(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

function emptyResult(input) {
    return {
        assignments: { ...((input && input.fixedAssignments) || {}) },
        unplaced: Array.isArray(input?.students) ? input.students : [],
        score: 0,
        scoreVector: ZERO(),
        unmet: [],
        satisfied: [],
        conflicts: [],
        warnings: [],
        summary: { total: 0, kept: 0, unmet: 0 },
    };
}

/** 학생·좌석·규칙을 받아 자리 배치를 계산한다. 예외를 던지지 않는다. */
export function solveArrangement(input) {
    try {
        return solveInner(input || {});
    } catch (e) {
        console.error(e);
        return emptyResult(input);
    }
}

function summarize(unmet, satisfied) {
    const count = (list) => list.filter((u) => u.tier <= 3).length;
    const bad = count(unmet);
    const ok = count(satisfied);
    return { total: bad + ok, kept: ok, unmet: bad };
}

function unplacedWarning(list) {
    if (!list || list.length === 0) return [];
    const names = list.map((s) => s.name).join(', ');
    return [`좌석이 부족해 ${list.length}명이 앉지 못했어요: ${names}`];
}

function finish(assignments, unplaced, ctx) {
    const ev = evaluate(assignments, ctx, true);
    return {
        assignments,
        unplaced,
        score: weightedScore(ev.vec),
        scoreVector: ev.vec,
        unmet: ev.unmet,
        satisfied: ev.satisfied,
        conflicts: ctx.conflicts,
        warnings: [...ctx.warnings, ...unplacedWarning(unplaced)],
        summary: summarize(ev.unmet, ev.satisfied),
    };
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
        maxAttempts = 1200,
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
        return finish({ ...fixed }, candidates, ctx);
    }

    const freeSeats = seats.map((s) => s.id).filter((sid) => !fixed[sid]);

    // 학생별 가중치(제약이 많고 높은 단계 규칙이 걸린 학생부터 앉힌다)
    const weightOf = (st) => {
        let w = 0;
        const scale = (ctx.tierOfName[st.name] ?? 9) <= 2 ? 2 : 1;
        if (ctx.first.has(st.name)) w += 100 * scale;
        if (ctx.front.has(st.name)) w += 50 * scale;
        if (ctx.noBack.has(st.name)) w += 30 * scale;
        if (ctx.avoidOf[st.name]) w += 40 * scale;
        if (ctx.forceOf[st.name]) w += 20 * scale;
        if (ctx.byName.get(st.name)?.some((it) => it.type === 'PREFER_BACK')) w += 5;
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

    const { avoidOf, forceOf } = ctx;
    const attempts = Math.max(1, Math.floor(maxAttempts));
    let best = null;
    let bestVec = null;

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
            // 단짝이 이미 앉아 있으면 그 짝 자리(없으면 앞뒤 자리)를 먼저 찾는다
            if (usePairRules && forceOf[st.name]) {
                const near = (rel) => remaining.findIndex((sid) => {
                    if (!okSeat(sid, true)) return false;
                    for (const other of forceOf[st.name]) {
                        for (const os of nameSeat[other] || []) {
                            if (geo[rel][sid].has(os)) return true;
                        }
                    }
                    return false;
                });
                idx = near('partner');
                if (idx === -1) idx = near('adjacent');
            }
            if (idx === -1) idx = remaining.findIndex((sid) => okSeat(sid, true));
            if (idx === -1) idx = remaining.findIndex((sid) => okSeat(sid, false));
            if (idx === -1) idx = 0; // 지정 위반을 감수하고 아무 좌석에나 앉힌다

            const sid = remaining.splice(idx, 1)[0];
            cur[sid] = st;
            (nameSeat[st.name] = nameSeat[st.name] || []).push(sid);
        }

        const vec = evaluate(cur, ctx, false).vec;
        if (best === null || compareScore(vec, bestVec) < 0) {
            bestVec = vec;
            best = cur;
            if (isZero(vec)) break;
        }
    }

    // 국소 개선 1: 무작위 교환. 같은 점수(평지)로 가는 이동도 가끔 받아 막힘을 줄인다.
    const swap = (a, b) => {
        const sa = best[a];
        const sb = best[b];
        if (sb) best[a] = sb; else delete best[a];
        if (sa) best[b] = sa; else delete best[b];
    };
    if (!isZero(bestVec) && freeSeats.length >= 2) {
        const iterations = Math.max(LOCAL_SEARCH_MIN_ITERATIONS, seated.length * LOCAL_SEARCH_PER_STUDENT);
        for (let i = 0; i < iterations && !isZero(bestVec); i++) {
            const a = freeSeats[Math.floor(rng() * freeSeats.length)];
            const b = freeSeats[Math.floor(rng() * freeSeats.length)];
            if (a === b || (!best[a] && !best[b])) continue;
            swap(a, b);
            const vec = evaluate(best, ctx, false).vec;
            const cmp = compareScore(vec, bestVec);
            if (cmp < 0 || (cmp === 0 && rng() < PLATEAU_RATE)) {
                bestVec = vec;
            } else {
                swap(a, b);
            }
        }
    }

    // 국소 개선 2: 모든 두 좌석 교환을 살펴 더 좋아지는 교환이 없을 때까지 반복(결정적)
    for (let pass = 0; pass < 100 && !isZero(bestVec); pass++) {
        let improved = false;
        for (let i = 0; i < freeSeats.length; i++) {
            for (let j = i + 1; j < freeSeats.length; j++) {
                const a = freeSeats[i];
                const b = freeSeats[j];
                if (!best[a] && !best[b]) continue;
                swap(a, b);
                const vec = evaluate(best, ctx, false).vec;
                if (compareScore(vec, bestVec) < 0) {
                    bestVec = vec;
                    improved = true;
                } else {
                    swap(a, b);
                }
            }
        }
        if (!improved) break;
    }

    return finish(best, unplaced, ctx);
}
