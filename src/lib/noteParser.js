// 특이사항(details)과 hidden 시트 규칙을 해석해 배치 알고리즘이 쓰는 규칙으로 정리한다.
// 순수 함수만 둔다(React·브라우저 API 사용 금지).

const MALE_WORDS = new Set(['남', '남자', '남성', '남학생', 'm', 'male', 'boy']);
const FEMALE_WORDS = new Set(['여', '여자', '여성', '여학생', 'f', 'female', 'girl']);

/** 성별 표기를 '남' | '여' | '' 로 통일한다. */
export function normalizeGender(value) {
    const v = String(value ?? '').trim().toLowerCase();
    if (MALE_WORDS.has(v)) return '남';
    if (FEMALE_WORDS.has(v)) return '여';
    return '';
}

/** 시트·저장본에서 온 학생 객체를 표준 형태로 맞춘다. */
export function normalizeStudent(raw) {
    const r = raw || {};
    return {
        id: String(r.id ?? '').trim(),
        name: String(r.name ?? '').trim(),
        gender: normalizeGender(r.gender),
        details: String(r.details ?? ''),
        note: String(r.note ?? ''),
    };
}

/** 이름 구분자: 쉼표 · 가운뎃점 · 슬래시 · 세미콜론 · 줄바꿈 · 공백 */
export const NAME_SPLIT_RE = /[,·/;\n\s]+/;

/** 칸 하나(문자열 또는 배열) → 이름 목록. 앞뒤 공백을 지우고 빈 값은 버린다. */
export function splitNames(entry) {
    if (Array.isArray(entry)) return entry.flatMap(splitNames);
    return String(entry ?? '').split(NAME_SPLIT_RE).map((t) => t.trim()).filter(Boolean);
}

/** "가,나" "가/나" "가·나" "가 나" → ['가','나'] / 두 명 미만이면 null */
export function parsePair(text) {
    if (Array.isArray(text)) {
        const arr = text.map((t) => String(t ?? '').trim()).filter(Boolean);
        return arr.length >= 2 ? [arr[0], arr[1]] : null;
    }
    const parts = String(text ?? '')
        .split(NAME_SPLIT_RE)
        .map((t) => t.trim())
        .filter(Boolean);
    return parts.length >= 2 ? [parts[0], parts[1]] : null;
}

const NEGATIVE_AFTER_FRONT = /^(?:제외|금지|싫|안됨|안돼|불가)/;
const NO_BACK_RE = /(?:뒷자리|뒷줄|뒤)(?:자리|줄)?(?:는|은|에는)?(?:제외|금지|싫어|안됨|안돼|불가|x)/;
const PREFER_BACK_RE = /키큼|키가큼|키가크|(?:뒷자리|뒤)(?:는|가)?(?:희망|선호)/;
const PARTNER_RE = /([가-힣a-zA-Z]{2,4}?)\s*(?:와|과|이랑|랑)\s*짝/;

/** 특이사항 문장을 분류한다. 공백·대소문자는 무시한다. */
export function classifyNote(details) {
    const original = String(details ?? '');
    const s = original.toLowerCase().replace(/\s+/g, '');

    const first = /맨앞|첫줄|(?<![0-9])1줄(?![0-9])/.test(s);

    let front = false;
    if (!first) {
        if (/시력|안경|2줄|한두줄/.test(s)) {
            front = true;
        } else {
            // '앞' 바로 뒤에 부정어가 오지 않는 '앞'이 하나라도 있으면 앞자리 희망
            const re = /앞/g;
            let m;
            while ((m = re.exec(s)) !== null) {
                const rest = s.slice(m.index + 1).replace(/^(?:자리|줄|쪽)/, '');
                if (!NEGATIVE_AFTER_FRONT.test(rest)) {
                    front = true;
                    break;
                }
            }
        }
    }

    const noBack = NO_BACK_RE.test(s);
    const preferBack = !noBack && PREFER_BACK_RE.test(s);

    const pm = original.match(PARTNER_RE);
    const partner = pm && pm[1] ? pm[1].trim() : null;

    return { first, front, preferBack, noBack, partner };
}

// ── 규칙 모델 ──────────────────────────────────────────────
// 정리된 규칙 하나: { type, tier, source: 'hidden' | 'note', names: [이름…] }
export const RULE_LABEL = {
    AVOID_PAIR: '짝 금지',
    FORCE_PAIR: '짝 희망',
    FORCE_FIRST: '맨 앞줄',
    FORCE_FRONT: '1~2줄',
    NO_BACK: '뒷줄 금지',
    PREFER_BACK: '뒷자리 희망',
};
const PAIR_TYPES = new Set(['AVOID_PAIR', 'FORCE_PAIR']);
const SOURCE_LABEL = { hidden: '히든 시트', note: '특이사항' };

/** 규칙이 속한 단계: 짝 금지(hidden)=T1, 자리·짝 요청(hidden)=T2, 특이사항=T3 */
export function ruleTier(type, source) {
    if (source === 'note') return 3;
    return type === 'AVOID_PAIR' ? 1 : 2;
}

/** "히든 시트 짝 금지: 가온·나래" 형태의 한 줄 설명 */
export function describeRule(item) {
    return `${SOURCE_LABEL[item.source] || item.source} ${RULE_LABEL[item.type] || item.type}: ${item.names.join('·')}`;
}

function makeItem(type, source, names) {
    return { type, tier: ruleTier(type, source), source, names };
}

function ruleKey(item) {
    const names = PAIR_TYPES.has(item.type) ? [...item.names].sort() : item.names;
    return `${item.type}|${names.join('\u0000')}`;
}

/**
 * hidden 규칙 + 특이사항 → 정규화된 규칙. 규칙 정리(우선순위 명세 §3·§4)는 여기서 한 번만 한다.
 * @returns 호환용 배열(avoidPairs 등) + items(정리된 규칙 목록) + conflicts + warnings
 */
export function buildRules(students, hiddenRules) {
    const h = hiddenRules || {};
    const warnings = [];
    const conflicts = [];
    const warn = (msg) => { if (!warnings.includes(msg)) warnings.push(msg); };

    const roster = new Map(); // 이름 → 학생 수
    (students || []).forEach((st) => {
        const name = String(st?.name ?? '').trim();
        if (name) roster.set(name, (roster.get(name) || 0) + 1);
    });
    const validate = roster.size > 0; // 명단이 비어 있으면 대조할 근거가 없다

    const raw = [];

    // 명단에 없는 이름은 버리고 경고한다
    const knownNames = (names, where) => names.filter((n) => {
        if (validate && !roster.has(n)) {
            warn(`${where}의 '${n}'은 명단에 없어요`);
            return false;
        }
        return true;
    });

    // ① hidden: 한 사람씩 적용되는 칸
    const singleCols = [
        ['noBackRow', 'NO_BACK'],
        ['forceFrontRow', 'FORCE_FRONT'],
        ['forceFirstRow', 'FORCE_FIRST'],
    ];
    singleCols.forEach(([key, type]) => {
        (h[key] || []).forEach((cell) => {
            knownNames(splitNames(cell), '히든 시트').forEach((n) => {
                raw.push(makeItem(type, 'hidden', [n]));
            });
        });
    });

    // ② hidden: 짝 금지(칸 안 모든 조합) · 짝 희망(이어지는 두 명씩)
    const cellNames = (cell, label) => {
        const all = splitNames(cell);
        const uniqNames = [...new Set(all)];
        if (uniqNames.length < all.length && uniqNames.length >= 1) {
            warn(`히든 시트 ${label} 칸 '${all.join(', ')}'에 같은 이름이 겹쳐서 한 번만 썼어요`);
        }
        return knownNames(uniqNames, '히든 시트');
    };
    (h.avoidPairs || []).forEach((cell) => {
        const names = cellNames(cell, RULE_LABEL.AVOID_PAIR);
        if (names.length < 2) {
            if (splitNames(cell).length > 0 && names.length === 1) {
                warn(`히든 시트 ${RULE_LABEL.AVOID_PAIR} 칸 '${splitNames(cell).join(', ')}'은 짝을 이룰 두 명이 없어 건너뛰었어요`);
            }
            return;
        }
        for (let i = 0; i < names.length; i++) {
            for (let j = i + 1; j < names.length; j++) raw.push(makeItem('AVOID_PAIR', 'hidden', [names[i], names[j]]));
        }
    });
    (h.forcePairs || []).forEach((cell) => {
        const names = cellNames(cell, RULE_LABEL.FORCE_PAIR);
        if (names.length < 2) {
            if (splitNames(cell).length > 0 && names.length === 1) {
                warn(`히든 시트 ${RULE_LABEL.FORCE_PAIR} 칸 '${splitNames(cell).join(', ')}'은 짝을 이룰 두 명이 없어 건너뛰었어요`);
            }
            return;
        }
        if (names.length >= 3) warn(`히든 시트 ${RULE_LABEL.FORCE_PAIR} '${names.join('-')}'는 3명 이상이라 모두가 짝이 될 수 없어요(이어지는 두 명씩만 요청)`);
        for (let i = 0; i + 1 < names.length; i++) raw.push(makeItem('FORCE_PAIR', 'hidden', [names[i], names[i + 1]]));
    });

    // ③ 특이사항(학생명렬 E열)
    (students || []).forEach((st) => {
        const name = String(st?.name ?? '').trim();
        if (!name) return;
        const c = classifyNote(st.details);
        if (c.first) raw.push(makeItem('FORCE_FIRST', 'note', [name]));
        else if (c.front) raw.push(makeItem('FORCE_FRONT', 'note', [name]));
        if (c.noBack) raw.push(makeItem('NO_BACK', 'note', [name]));
        if (c.preferBack) raw.push(makeItem('PREFER_BACK', 'note', [name]));
        if (c.partner) {
            if (c.partner === name) {
                warn(`특이사항(${name})의 짝이 자기 자신이라 버렸어요`);
            } else if (knownNames([c.partner], `특이사항(${name})`).length) {
                raw.push(makeItem('FORCE_PAIR', 'note', [name, c.partner]));
            }
        }
    });

    // ④ 중복 제거: 같은 요청이 hidden과 특이사항에 모두 있으면 hidden만 남는다(raw는 hidden이 먼저)
    const seen = new Set();
    let items = raw.filter((it) => {
        const k = ruleKey(it);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
    });

    const drop = (dropped, kept, reason) => {
        conflicts.push({ kept: describeRule(kept), dropped: describeRule(dropped), reason });
        items = items.filter((it) => it !== dropped);
    };
    const findOne = (type, name) => items.find((it) => it.type === type && it.names[0] === name);

    // ⑤ 맨 앞줄 ⊂ 1~2줄: 맨 앞줄만 남기되 더 높은 단계(hidden)를 따른다
    items.filter((it) => it.type === 'FORCE_FIRST').forEach((first) => {
        const front = findOne('FORCE_FRONT', first.names[0]);
        if (!front) return;
        if (front.tier < first.tier) { first.tier = front.tier; first.source = front.source; }
        drop(front, first, `${first.names[0]}: 맨 앞줄이 1~2줄을 포함해서 맨 앞줄만 남겼어요`);
    });

    // ⑥ 짝 금지 ↔ 짝 희망: 짝 금지가 이긴다
    items.filter((it) => it.type === 'AVOID_PAIR').forEach((avoid) => {
        const key = [...avoid.names].sort().join('\u0000');
        items.filter((it) => it.type === 'FORCE_PAIR' && [...it.names].sort().join('\u0000') === key)
            .forEach((force) => drop(force, avoid, `${avoid.names.join('·')}: 짝 금지와 짝 희망이 함께 있어 짝 금지를 따랐어요`));
    });

    // ⑦ 앞쪽 규칙 ↔ 뒷자리 희망: 앞쪽 규칙이 이긴다
    items.filter((it) => it.type === 'PREFER_BACK').forEach((back) => {
        const name = back.names[0];
        const front = findOne('FORCE_FIRST', name) || findOne('FORCE_FRONT', name);
        if (front) drop(back, front, `${name}: 앞줄 요청과 뒷자리 희망이 함께 있어 앞줄 요청을 따랐어요`);
    });

    // ⑧ 같은 이름 학생이 여럿이면 두 학생 모두에 적용된다
    const usedNames = new Set(items.flatMap((it) => it.names));
    usedNames.forEach((n) => {
        if ((roster.get(n) || 0) > 1) warn(`'${n}'이 ${roster.get(n)}명이라 규칙이 둘 다에 적용돼요`);
    });

    const namesOf = (type) => items.filter((it) => it.type === type).map((it) => it.names[0]);
    const pairsOf = (type) => items.filter((it) => it.type === type).map((it) => [...it.names]);
    return {
        avoidPairs: pairsOf('AVOID_PAIR'),
        forcePairs: pairsOf('FORCE_PAIR'),
        noBackRow: namesOf('NO_BACK'),
        forceFrontRow: namesOf('FORCE_FRONT'),
        forceFirstRow: namesOf('FORCE_FIRST'),
        preferBackRow: namesOf('PREFER_BACK'),
        items,
        conflicts,
        warnings,
    };
}

/** 프로젝터 화면에 보여 줄 요약. hidden 시트 규칙은 넣지 않는다. */
export function summarizeNoteRules(students) {
    const out = { first: [], front: [], preferBack: [], noBack: [], pairs: [] };
    (students || []).forEach((st) => {
        const name = String(st?.name ?? '').trim();
        if (!name) return;
        const c = classifyNote(st.details);
        if (c.first) out.first.push(name);
        else if (c.front) out.front.push(name);
        if (c.preferBack && !c.first && !c.front) out.preferBack.push(name); // 앞줄 요청이 이긴다(명세 07 §3-4)
        if (c.noBack) out.noBack.push(name);
        if (c.partner) out.pairs.push(`${name}·${c.partner}`);
    });
    return out;
}
