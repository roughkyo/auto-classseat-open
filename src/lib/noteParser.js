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

/** "가,나" "가/나" "가·나" "가 나" → ['가','나'] / 두 명 미만이면 null */
export function parsePair(text) {
    if (Array.isArray(text)) {
        const arr = text.map((t) => String(t ?? '').trim()).filter(Boolean);
        return arr.length >= 2 ? [arr[0], arr[1]] : null;
    }
    const parts = String(text ?? '')
        .split(/[,/·\s]+/)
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

function uniq(list) {
    const out = [];
    const seen = new Set();
    (list || []).forEach((v) => {
        const t = String(v ?? '').trim();
        if (t && !seen.has(t)) {
            seen.add(t);
            out.push(t);
        }
    });
    return out;
}

function uniqPairs(list, sortNames) {
    const out = [];
    const seen = new Set();
    (list || []).forEach((p) => {
        const pair = parsePair(p);
        if (!pair) return;
        const arr = sortNames ? [...pair].sort() : pair;
        const key = [...pair].sort().join('\u0000');
        if (seen.has(key)) return;
        seen.add(key);
        out.push(arr);
    });
    return out;
}

/** hidden 규칙 + 특이사항 → 정규화된 규칙 */
export function buildRules(students, hiddenRules) {
    const h = hiddenRules || {};
    const avoidPairs = uniqPairs(h.avoidPairs, false);
    const forcePairsRaw = [...(h.forcePairs || [])];
    const noBackRow = [...(h.noBackRow || [])];
    const forceFrontRow = [...(h.forceFrontRow || [])];
    const forceFirstRow = [...(h.forceFirstRow || [])];
    const preferBackRow = [];

    (students || []).forEach((st) => {
        const name = String(st?.name ?? '').trim();
        if (!name) return;
        const c = classifyNote(st.details);
        if (c.first) forceFirstRow.push(name);
        else if (c.front) forceFrontRow.push(name);
        if (c.noBack) noBackRow.push(name);
        if (c.preferBack) preferBackRow.push(name);
        if (c.partner && c.partner !== name) forcePairsRaw.push([name, c.partner]);
    });

    const first = uniq(forceFirstRow);
    const firstSet = new Set(first);
    return {
        avoidPairs,
        forcePairs: uniqPairs(forcePairsRaw, true),
        noBackRow: uniq(noBackRow),
        forceFrontRow: uniq(forceFrontRow).filter((n) => !firstSet.has(n)),
        forceFirstRow: first,
        preferBackRow: uniq(preferBackRow),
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
        if (c.preferBack) out.preferBack.push(name);
        if (c.noBack) out.noBack.push(name);
        if (c.partner) out.pairs.push(`${name}♥${c.partner}`);
    });
    return out;
}
