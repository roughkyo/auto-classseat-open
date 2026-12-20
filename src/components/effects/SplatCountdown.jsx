import React, { useEffect, useMemo, useState } from 'react';
import { motion as Motion, AnimatePresence, useAnimation } from 'framer-motion';

// ── 스플랫(물감 튄 자국) 카운트다운 ─────────────────────────────
// 숫자가 '쾅' 내려꽂히는 순간 뒤에서 물감이 터진다. 이전 숫자의 스플랫은 옅게 남아 쌓인다.
// 전부 인라인 SVG + transform/opacity 애니메이션이라 로컬판 CSP(외부 자원 금지)에서도 동작한다.

const IMPACT = 0.12; // 숫자가 닿는 시점(초). 스플랫·흔들림이 이 시점에 터진다.

// 숫자별 팔레트: 스플랫 색 / 숫자 채움 / 숫자 외곽선
const PALETTE = {
    3: { splat: '#4B2FD6', fill: '#F7F6F3', stroke: '#16151A' },
    2: { splat: '#C6F432', fill: '#16151A', stroke: '#FFFFFF' },
    1: { splat: '#FF3D8B', fill: '#F7F6F3', stroke: '#16151A' },
};

// 화면에 겹쳐 쌓일 때 숫자별 위치(vmin 단위) — 3장이 벽처럼 겹치도록 어긋나게 둔다
const OFFSET = { 3: [-11, -7], 2: [10, 5], 1: [0, 0] };

// 불규칙 얼룩 path 3종: 반지름 배열을 부드러운 곡선으로 이어 만든다
const BLOB_RADII = {
    3: [150, 108, 172, 118, 160, 104, 176, 124, 156, 112, 166, 100, 172, 118],
    2: [140, 176, 104, 166, 130, 182, 100, 160, 136, 172, 108, 168, 126, 150],
    1: [166, 120, 146, 176, 110, 170, 140, 114, 178, 130, 160, 104, 150, 172],
};

const blobPath = (radii) => {
    const n = radii.length;
    const pts = radii.map((r, i) => {
        const a = (i / n) * Math.PI * 2;
        return [Math.cos(a) * r, Math.sin(a) * r];
    });
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const f = (v) => v.toFixed(1);
    const start = mid(pts[n - 1], pts[0]);
    let d = `M${f(start[0])} ${f(start[1])}`;
    for (let i = 0; i < n; i++) {
        const c = pts[i];
        const m = mid(pts[i], pts[(i + 1) % n]);
        d += `Q${f(c[0])} ${f(c[1])} ${f(m[0])} ${f(m[1])}`;
    }
    return `${d}Z`;
};

// 결정적 난수(숫자별 방울 위치를 고정)
const rng = (seed) => () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const SPLATS = [3, 2, 1].reduce((acc, n) => {
    const rand = rng(n * 977);
    const count = 6 + Math.floor(rand() * 5); // 6~10개
    const drops = Array.from({ length: count }, (_, k) => {
        const a = ((k + rand() * 0.8) / count) * Math.PI * 2;
        const dist = 196 + rand() * 56;
        return { x: Math.cos(a) * dist, y: Math.sin(a) * dist, r: 7 + rand() * 15, d: rand() * 0.06 };
    });
    // 아래로 흘러내리는 드립 2~3줄
    const dripCount = 2 + Math.floor(rand() * 2);
    const drips = Array.from({ length: dripCount }, (_, k) => ({
        x: -80 + k * (160 / Math.max(dripCount - 1, 1)) + (rand() * 24 - 12),
        y: 70 + rand() * 30,
        w: 20 + rand() * 12,
        h: 120 + rand() * 70,
    }));
    acc[n] = { path: blobPath(BLOB_RADII[n]), drops, drips };
    return acc;
}, {});

const SIZE = 'min(86vmin, 640px)';

// 숫자 한 장의 스플랫 레이어
function SplatLayer({ n, current, cfg, reduceMotion }) {
    const { path, drops, drips } = SPLATS[n];
    const color = PALETTE[n].splat;
    const [ox, oy] = OFFSET[n];
    return (
        <Motion.div
            className="absolute left-1/2 top-1/2"
            style={{
                width: SIZE,
                height: SIZE,
                marginLeft: `calc(${SIZE} / -2)`,
                marginTop: `calc(${SIZE} / -2)`,
                translate: `${ox}vmin ${oy}vmin`,
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: current ? 1 : 0.25 }}
            transition={{ duration: reduceMotion ? 0.2 : 0.25, delay: current && !reduceMotion ? IMPACT : 0 }}
        >
            <svg viewBox="-270 -270 540 540" width="100%" height="100%" aria-hidden="true" style={{ overflow: 'visible' }}>
                <g transform={`rotate(${cfg.rot}) scale(${cfg.flip} 1)`}>
                    <Motion.g
                        style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
                        initial={reduceMotion ? false : { scale: 0.25 }}
                        animate={{ scale: 1 }}
                        transition={{ type: 'spring', stiffness: 700, damping: 17, delay: IMPACT }}
                    >
                        <path d={path} fill={color} />
                        {drops.map((d, i) => (
                            <Motion.circle
                                key={i}
                                cx={d.x}
                                cy={d.y}
                                r={d.r}
                                fill={color}
                                initial={reduceMotion ? false : { opacity: 0 }}
                                animate={{ opacity: 1 }}
                                transition={{ duration: 0.05, delay: IMPACT + 0.05 + d.d }}
                            />
                        ))}
                        {!reduceMotion && drips.map((d, i) => (
                            <Motion.rect
                                key={i}
                                x={d.x - d.w / 2}
                                y={d.y}
                                width={d.w}
                                height={d.h}
                                rx={d.w / 2}
                                fill={color}
                                style={{ transformBox: 'fill-box', transformOrigin: 'top' }}
                                initial={{ scaleY: 0 }}
                                animate={{ scaleY: 1 }}
                                transition={{ duration: 0.9 + i * 0.15, delay: IMPACT + 0.12, ease: [0.3, 0.1, 0.4, 1] }}
                            />
                        ))}
                    </Motion.g>
                </g>
            </svg>
        </Motion.div>
    );
}

export default function SplatCountdown({ value, reduceMotion }) {
    const shake = useAnimation();
    // 레이어마다 회전·좌우반전을 한 번만 뽑는다
    const [cfgs] = useState(() => {
        const r = rng(Date.now() % 100000);
        return [3, 2, 1].reduce((acc, n) => {
            acc[n] = { rot: Math.round(r() * 120 - 60), flip: r() > 0.5 ? -1 : 1 };
            return acc;
        }, {});
    });
    const layers = useMemo(() => (value ? [3, 2, 1].filter((n) => n >= value) : []), [value]);

    // 충격 순간 배경 전체가 4~6px 미세하게 흔들린다
    useEffect(() => {
        if (!value || reduceMotion) return;
        shake.start({
            x: [0, -5, 5, -4, 3, 0],
            y: [0, 4, -5, 3, -2, 0],
            transition: { duration: 0.26, delay: IMPACT, ease: 'easeOut' },
        });
    }, [value, reduceMotion, shake]);

    return (
        <AnimatePresence>
            {value ? (
                <Motion.div
                    className="pointer-events-none absolute inset-0 z-[60] overflow-hidden"
                    style={{ background: 'rgba(239, 237, 232, .82)' }}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    aria-live="assertive"
                >
                    <Motion.div className="absolute inset-0" animate={shake}>
                        {layers.map((n) => (
                            <SplatLayer key={n} n={n} current={n === value} cfg={cfgs[n]} reduceMotion={reduceMotion} />
                        ))}
                        <div className="absolute inset-0 flex items-center justify-center">
                            <Motion.div
                                key={value}
                                className="select-none leading-none"
                                style={{
                                    fontFamily: "Paperlogy, 'Pretendard Variable', Pretendard, sans-serif",
                                    fontWeight: 900,
                                    fontSize: 'clamp(150px, 30vmin, 240px)',
                                    letterSpacing: '-0.04em',
                                    color: PALETTE[value].fill,
                                    WebkitTextStroke: `14px ${PALETTE[value].stroke}`,
                                    paintOrder: 'stroke fill',
                                    textShadow: '9px 9px 0 #16151A',
                                    willChange: 'transform',
                                }}
                                initial={reduceMotion ? { opacity: 0 } : { scale: 2.4, opacity: 0 }}
                                animate={reduceMotion ? { opacity: 1 } : { scale: [2.4, 0.9, 1], opacity: 1 }}
                                transition={reduceMotion
                                    ? { duration: 0.2 }
                                    : { scale: { duration: 0.16, times: [0, 0.7, 1], ease: ['easeIn', 'easeOut'] }, opacity: { duration: 0.05 } }}
                            >
                                {value}
                            </Motion.div>
                        </div>
                    </Motion.div>
                </Motion.div>
            ) : null}
        </AnimatePresence>
    );
}
