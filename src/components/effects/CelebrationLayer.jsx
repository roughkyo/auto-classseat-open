import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion as Motion } from 'framer-motion';

// ── 캐릭터 축하 연출 ─────────────────────────────────────────
// 오리지널 캐릭터 3종(의자·젤리·번개별)을 인라인 SVG로 그려 튀어나오게 한다.
// 외부 이미지·폰트 없이 transform/opacity만 움직이므로 로컬판 CSP에서도 동작한다.

const INK = '#16151A';
const PURPLE = '#4B2FD6';
const LIME = '#C6F432';
const PINK = '#FF3D8B';
const TOTAL_MS = 2000;
const REDUCED_MS = 800;

// ── 표정 ────────────────────────────────────────────────────
// expr: 'base' | 'wink' | 'happy'
function Face({ expr, cx, cy, s = 1 }) {
    const ex = 22 * s;
    const eyeY = cy;
    const eye = (x) => (
        <g key={x}>
            <ellipse cx={x} cy={eyeY} rx={7 * s} ry={10 * s} fill={INK} />
            <circle cx={x + 2.5 * s} cy={eyeY - 3.5 * s} r={3 * s} fill="#fff" />
        </g>
    );
    const stroke = { stroke: INK, strokeWidth: 4 * s, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' };
    let eyes;
    if (expr === 'happy') {
        // >< 웃음 눈
        const l = cx - ex;
        const r = cx + ex;
        eyes = (
            <>
                <path d={`M${l - 8 * s} ${eyeY - 8 * s} L${l + 6 * s} ${eyeY} L${l - 8 * s} ${eyeY + 8 * s}`} {...stroke} />
                <path d={`M${r + 8 * s} ${eyeY - 8 * s} L${r - 6 * s} ${eyeY} L${r + 8 * s} ${eyeY + 8 * s}`} {...stroke} />
            </>
        );
    } else if (expr === 'wink') {
        const r = cx + ex;
        eyes = (
            <>
                {eye(cx - ex)}
                <path d={`M${r - 9 * s} ${eyeY + 3 * s} Q${r} ${eyeY - 9 * s} ${r + 9 * s} ${eyeY + 3 * s}`} {...stroke} />
            </>
        );
    } else {
        eyes = <>{eye(cx - ex)}{eye(cx + ex)}</>;
    }
    const my = cy + 17 * s;
    let mouth;
    if (expr === 'happy') {
        mouth = (
            <g>
                <path d={`M${cx - 13 * s} ${my - 2 * s} Q${cx} ${my + 26 * s} ${cx + 13 * s} ${my - 2 * s} Z`} fill={INK} stroke={INK} strokeWidth={3 * s} strokeLinejoin="round" />
                <path d={`M${cx - 7 * s} ${my + 9 * s} Q${cx} ${my + 4 * s} ${cx + 7 * s} ${my + 9 * s} Q${cx} ${my + 15 * s} ${cx - 7 * s} ${my + 9 * s}Z`} fill={PINK} />
            </g>
        );
    } else if (expr === 'wink') {
        mouth = <path d={`M${cx - 12 * s} ${my} Q${cx} ${my + 14 * s} ${cx + 12 * s} ${my}`} {...stroke} />;
    } else {
        mouth = <path d={`M${cx - 7 * s} ${my + 1 * s} Q${cx} ${my + 8 * s} ${cx + 7 * s} ${my + 1 * s}`} {...stroke} />;
    }
    return (
        <g>
            <ellipse cx={cx - 36 * s} cy={cy + 14 * s} rx={9 * s} ry={6 * s} fill="#FF8FB8" opacity="0.9" />
            <ellipse cx={cx + 36 * s} cy={cy + 14 * s} rx={9 * s} ry={6 * s} fill="#FF8FB8" opacity="0.9" />
            {eyes}
            {mouth}
        </g>
    );
}

// ── 몸통: 흰 스티커 테두리(바깥) + 잉크 외곽선(안쪽) 두 번 그린다 ──────
function Sticker({ Shapes, fill }) {
    const Body = Shapes;
    return (
        <>
            <g fill="#fff" stroke="#fff" strokeWidth={20} strokeLinejoin="round" strokeLinecap="round"><Body /></g>
            <g fill={fill} stroke={INK} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round"><Body /></g>
        </>
    );
}

// 1) 통통한 학교 의자
const ChairShapes = () => (
    <>
        <rect x="48" y="146" width="15" height="46" rx="7" />
        <rect x="137" y="146" width="15" height="46" rx="7" />
        <rect x="72" y="150" width="14" height="40" rx="7" />
        <rect x="114" y="150" width="14" height="40" rx="7" />
        <rect x="38" y="10" width="124" height="116" rx="42" />
        <ellipse cx="20" cy="104" rx="14" ry="11" transform="rotate(-25 20 104)" />
        <ellipse cx="180" cy="104" rx="14" ry="11" transform="rotate(25 180 104)" />
        <rect x="20" y="118" width="160" height="40" rx="20" />
    </>
);
const Chair = ({ expr }) => (
    <svg viewBox="-12 -8 224 214" width="100%" height="100%" aria-hidden="true">
        <Sticker Shapes={ChairShapes} fill={PURPLE} />
        <path d="M60 30 Q76 22 92 24" stroke="#fff" strokeWidth="5" strokeLinecap="round" fill="none" opacity="0.5" />
        <Face expr={expr} cx={100} cy={66} s={1.05} />
    </svg>
);

// 2) 말랑한 젤리 블롭
const BlobShapes = () => (
    <>
        <path d="M100 30 C152 26 184 70 180 122 C178 164 150 186 100 186 C50 186 22 164 20 122 C16 70 48 34 100 30Z" />
        <circle cx="100" cy="24" r="11" />
        <ellipse cx="16" cy="118" rx="12" ry="9" transform="rotate(-20 16 118)" />
        <ellipse cx="184" cy="118" rx="12" ry="9" transform="rotate(20 184 118)" />
    </>
);
const Blob = ({ expr }) => (
    <svg viewBox="-12 0 224 200" width="100%" height="100%" aria-hidden="true">
        <Sticker Shapes={BlobShapes} fill={LIME} />
        <path d="M52 66 Q60 50 78 46" stroke="#fff" strokeWidth="6" strokeLinecap="round" fill="none" opacity="0.7" />
        <Face expr={expr} cx={100} cy={112} s={1.15} />
    </svg>
);

// 3) 별/번개 친구
const starPoints = (cx, cy, R, r) => Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? R : r;
    return `${(cx + Math.cos(a) * rad).toFixed(1)},${(cy + Math.sin(a) * rad).toFixed(1)}`;
}).join(' ');
const STAR = starPoints(100, 104, 92, 56);
const StarShapes = () => (
    <>
        <rect x="74" y="160" width="16" height="32" rx="8" />
        <rect x="110" y="160" width="16" height="32" rx="8" />
        <polygon points={STAR} />
    </>
);
const Star = ({ expr }) => (
    <svg viewBox="-12 0 224 204" width="100%" height="100%" aria-hidden="true">
        <Sticker Shapes={StarShapes} fill={PINK} />
        {/* 머리 위 번개 안테나 */}
        <path d="M128 10 L112 34 L124 34 L116 56 L140 28 L127 28 Z" fill={LIME} stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
        <Face expr={expr} cx={100} cy={106} s={1.05} />
    </svg>
);

const CHARACTERS = [
    { key: 'chair', Art: Chair, size: 'min(28vh, 40vw)', from: { x: '-62vw', y: '0vh' }, rot: -9, stagger: 0, pos: { left: '7vw', bottom: '9vh' } },
    { key: 'blob', Art: Blob, size: 'min(24vh, 36vw)', from: { x: '62vw', y: '0vh' }, rot: 9, stagger: 0.05, pos: { right: '7vw', bottom: '9vh' } },
    { key: 'star', Art: Star, size: 'min(27vh, 38vw)', from: { x: '0vw', y: '75vh' }, rot: -6, stagger: 0.1, pos: { left: '50%', bottom: '3vh' } },
];

// 표정 순서: 기본 → 윙크 → >< 웃음
function useExpression(offsetMs) {
    const [expr, setExpr] = useState('base');
    useEffect(() => {
        const t1 = setTimeout(() => setExpr('wink'), 560 + offsetMs);
        const t2 = setTimeout(() => setExpr('happy'), 1020 + offsetMs);
        return () => { clearTimeout(t1); clearTimeout(t2); };
    }, [offsetMs]);
    return expr;
}

// 시간표(전체 1.92초 기준 비율): 등장 → 점프 2번 → 퇴장
const TIMES_OUTER = [0, 0.2, 0.77, 1];
const TIMES_INNER = [0, 0.2, 0.27, 0.37, 0.45, 0.53, 0.63, 0.71, 0.77, 1];

function Character({ def }) {
    const expr = useExpression(def.stagger * 1000);
    const { Art, size, from, rot, stagger, pos } = def;
    const centered = pos.left === '50%';
    return (
        <div className="absolute" style={{ width: size, height: size, ...pos, marginLeft: centered ? `calc(${size} / -2)` : undefined }}>
            {/* 바깥: 화면 밖에서 들어오고, 마지막에 아래로 툭 떨어진다 */}
            <Motion.div
                className="h-full w-full"
                initial={{ x: from.x, y: from.y }}
                animate={{ x: [from.x, '0vw', '0vw', '0vw'], y: [from.y, '0vh', '0vh', '80vh'] }}
                transition={{ duration: 1.92, delay: 0.08 + stagger, times: TIMES_OUTER, ease: ['easeOut', 'linear', 'easeIn'] }}
            >
                {/* 안쪽: 스쿼시&스트레치 점프와 살짝 기울기 */}
                <Motion.div
                    className="h-full w-full"
                    style={{ transformOrigin: '50% 100%', willChange: 'transform' }}
                    animate={{
                        y: ['0vh', '0vh', '-16vh', '0vh', '0vh', '-10vh', '0vh', '0vh', '0vh', '0vh'],
                        scaleX: [1, 1.3, 0.85, 1.25, 1, 0.88, 1.2, 1, 1, 1],
                        scaleY: [1, 0.72, 1.2, 0.78, 1, 1.12, 0.8, 1, 1, 1],
                        rotate: [0, 0, rot, -rot / 2, 0, -rot, rot / 2, 0, 0, 0],
                    }}
                    transition={{ duration: 1.92, delay: 0.08 + stagger, times: TIMES_INNER, ease: 'easeInOut' }}
                >
                    <Art expr={expr} />
                </Motion.div>
            </Motion.div>
        </div>
    );
}

// ── 흩어지는 SVG 도형 스티커 ──────────────────────────────────
const SHAPES = {
    star: <polygon points={starPoints(12, 12, 12, 5.5)} />,
    bolt: <path d="M13 -2 L2 12 H9 L6 26 L21 7 H13 Z" />,
    dot: <circle cx="12" cy="12" r="9" />,
    spark: <path d="M12 0 C13 8 16 11 24 12 C16 13 13 16 12 24 C11 16 8 13 0 12 C8 11 11 8 12 0Z" />,
};
const SHAPE_KEYS = Object.keys(SHAPES);
const BURST_COLORS = [PURPLE, LIME, PINK, '#FFFFFF', '#FFE14D'];

function makeBursts(count, w, h) {
    return Array.from({ length: count }, (_, i) => {
        const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
        const dist = (0.22 + Math.random() * 0.28) * Math.min(w, h) * 1.5;
        return {
            id: i,
            shape: SHAPE_KEYS[i % SHAPE_KEYS.length],
            color: BURST_COLORS[Math.floor(Math.random() * BURST_COLORS.length)],
            size: 22 + Math.random() * 26,
            dx: Math.cos(a) * dist * 1.25,
            dy: Math.sin(a) * dist * 0.85 - h * 0.05,
            fall: h * (0.25 + Math.random() * 0.25),
            spin: (Math.random() > 0.5 ? 1 : -1) * (240 + Math.random() * 360),
            delay: 0.14 + Math.random() * 0.12,
            dur: 1.35 + Math.random() * 0.3,
        };
    });
}

function Burst({ b }) {
    return (
        <Motion.div
            className="absolute"
            style={{ left: '50%', top: '52%', width: b.size, height: b.size, marginLeft: -b.size / 2, marginTop: -b.size / 2, willChange: 'transform' }}
            initial={{ x: 0, y: 0, scale: 0.2, rotate: 0, opacity: 1 }}
            animate={{
                x: [0, b.dx, b.dx * 1.08],
                y: [0, b.dy, b.dy + b.fall],
                scale: [0.2, 1.15, 1],
                rotate: [0, b.spin * 0.6, b.spin],
                opacity: [1, 1, 0],
            }}
            transition={{ duration: b.dur, delay: b.delay, times: [0, 0.38, 1], ease: ['easeOut', 'easeIn'] }}
        >
            <svg viewBox="0 0 24 28" width="100%" height="100%" aria-hidden="true" style={{ overflow: 'visible' }}>
                <g fill={b.color} stroke={INK} strokeWidth="2" strokeLinejoin="round">{SHAPES[b.shape]}</g>
            </svg>
        </Motion.div>
    );
}

// ── 말풍선 스티커 ─────────────────────────────────────────────
function Bubble({ reduceMotion }) {
    return (
        <div className="absolute left-1/2 flex justify-center" style={{ top: '27%', width: 0 }}>
            <Motion.div
                className="relative whitespace-nowrap"
                style={{ rotate: -6 }}
                initial={reduceMotion ? { opacity: 0 } : { scale: 0, opacity: 0 }}
                animate={reduceMotion
                    ? { opacity: [0, 1, 1, 0] }
                    : { scale: [0, 1.25, 1, 1, 0], opacity: [0, 1, 1, 1, 0] }}
                transition={reduceMotion
                    ? { duration: 0.8, times: [0, 0.25, 0.75, 1] }
                    : { duration: 1.5, delay: 0.35, times: [0, 0.1, 0.16, 0.85, 1], ease: 'easeOut' }}
            >
                <div
                    style={{
                        background: '#fff',
                        border: `4px solid ${INK}`,
                        borderRadius: 28,
                        padding: '10px 30px 14px',
                        boxShadow: `8px 8px 0 ${PURPLE}`,
                        fontFamily: "Paperlogy, 'Pretendard Variable', Pretendard, sans-serif",
                        fontWeight: 900,
                        fontSize: 'clamp(40px, 8vmin, 84px)',
                        letterSpacing: '-0.04em',
                        color: INK,
                        lineHeight: 1.1,
                    }}
                >
                    자리 확정!
                </div>
                <span
                    aria-hidden="true"
                    style={{
                        position: 'absolute', left: 48, bottom: -17, width: 28, height: 28, background: '#fff',
                        borderRight: `4px solid ${INK}`, borderBottom: `4px solid ${INK}`, transform: 'rotate(45deg)',
                    }}
                />
            </Motion.div>
        </div>
    );
}

// ── 흰 플래시 + 보라 충격파 링 2겹 ─────────────────────────────
function Shockwave() {
    return (
        <>
            <Motion.div
                className="absolute inset-0 bg-white"
                initial={{ opacity: 0.95 }}
                animate={{ opacity: 0 }}
                transition={{ duration: 0.08, ease: 'linear' }}
            />
            {[0, 0.12].map((delay, i) => (
                <Motion.div
                    key={delay}
                    className="absolute rounded-full"
                    style={{
                        left: '50%', top: '50%', width: '40vmin', height: '40vmin', marginLeft: '-20vmin', marginTop: '-20vmin',
                        border: `${i === 0 ? 10 : 6}px solid ${PURPLE}`, willChange: 'transform',
                    }}
                    initial={{ scale: 0.1, opacity: 0.95 }}
                    animate={{ scale: 6, opacity: 0 }}
                    transition={{ duration: 0.8, delay, ease: [0.1, 0.7, 0.3, 1] }}
                />
            ))}
        </>
    );
}

// 한 번의 연출. play가 바뀔 때마다 key로 새로 마운트되고, 끝나면 onDone으로 DOM에서 제거된다.
function Show({ reduceMotion, onDone }) {
    const bursts = useMemo(
        () => (reduceMotion ? [] : makeBursts(26, window.innerWidth, window.innerHeight)),
        [reduceMotion],
    );

    useEffect(() => {
        const t = setTimeout(onDone, reduceMotion ? REDUCED_MS : TOTAL_MS);
        return () => clearTimeout(t);
    }, [onDone, reduceMotion]);

    if (reduceMotion) {
        // 모션 줄이기: 캐릭터 하나와 말풍선이 0.8초 동안 페이드 인/아웃만
        const Art = CHARACTERS[0].Art;
        return (
            <div className="pointer-events-none fixed inset-0 z-[70] overflow-hidden" aria-hidden="true">
                <Motion.div
                    className="absolute"
                    style={{ width: '28vh', height: '28vh', left: '50%', bottom: '10vh', marginLeft: '-14vh' }}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: [0, 1, 1, 0] }}
                    transition={{ duration: 0.8, times: [0, 0.25, 0.75, 1] }}
                >
                    <Art expr="happy" />
                </Motion.div>
                <Bubble reduceMotion />
            </div>
        );
    }

    return (
        <div className="pointer-events-none fixed inset-0 z-[70] overflow-hidden" aria-hidden="true">
            <Shockwave />
            {bursts.map((b) => <Burst key={b.id} b={b} />)}
            {CHARACTERS.map((def) => <Character key={def.key} def={def} />)}
            <Bubble />
        </div>
    );
}

export default function CelebrationLayer({ play, reduceMotion, onDone }) {
    const [doneFor, setDoneFor] = useState(0);
    const handleDone = useCallback(() => {
        setDoneFor(play);
        if (onDone) onDone();
    }, [play, onDone]);

    if (!play || doneFor === play) return null;
    return <Show key={play} reduceMotion={!!reduceMotion} onDone={handleDone} />;
}
