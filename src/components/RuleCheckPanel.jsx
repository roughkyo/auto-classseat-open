// 규칙 점검 패널: 배치 결과에서 못 지킨 요청·조정된 충돌·경고·지킨 요청을 교사에게만 보여 준다.
// hidden 규칙이 드러날 수 있으므로 기본은 닫힘이고, 프로젝터 화면에 자동으로 펼치지 않는다.
//
// props
//   open    boolean
//   onClose () => void
//   result  solveArrangement 결과(null/undefined 허용). 쓰는 필드:
//           unmet[], satisfied[]  = { type, tier(0~5), source('hidden'|'note'|'option'|'designation'),
//                                     students[], seatIds[], reason }
//           conflicts[]           = { kept, dropped, reason }
//           warnings[]            = string
//           unplaced[]            = { name } (선택)
//           summary               = { total, kept, unmet } (선택, 없으면 tier 0~3 기준으로 계산)
import { useEffect, useRef, useState } from 'react';
import { motion as Motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { RollingNumber } from './ui/RollingNumber';

const TIER_NAME = ['교사 지정', '짝 금지', '자리 요청', '특이사항', '옵션', '옵션'];
const SOURCE_NAME = { hidden: '히든 시트', note: '특이사항', option: '화면 옵션', designation: '교사 지정' };

const asList = (v) => (Array.isArray(v) ? v : []);

function summarize(unmet, satisfied, summary) {
    if (summary && Number.isFinite(summary.total)) return summary;
    const bad = unmet.filter((u) => (u.tier ?? 9) <= 3).length;
    const ok = satisfied.filter((u) => (u.tier ?? 9) <= 3).length;
    return { total: bad + ok, kept: ok, unmet: bad };
}

function SectionTitle({ children, count }) {
    return (
        <h3 className="flex items-baseline gap-2 px-1 text-[13px] font-medium text-[var(--ink-3)]">
            <span>{children}</span>
            {count !== undefined && <span className="tabular-nums">{count}</span>}
        </h3>
    );
}

function RequestRow({ item, tone }) {
    const tier = Number.isInteger(item.tier) ? item.tier : 4;
    const dot = tone === 'bad' ? 'bg-[var(--danger)]' : 'bg-[var(--ok)]';
    const source = SOURCE_NAME[item.source];
    return (
        <li className="flex gap-3 border-t-[.5px] border-[var(--line)] px-4 py-3 first:border-t-0">
            <span aria-hidden="true" className={`mt-[8px] h-[8px] w-[8px] shrink-0 rounded-full ${dot}`} />
            <div className="min-w-0 flex-1">
                <p className="text-[14px] leading-[1.5] text-[var(--ink)] break-keep">{item.reason}</p>
                <p className="mt-1 text-[13px] text-[var(--ink-3)]">
                    {TIER_NAME[tier] ?? '옵션'}
                    {source && source !== TIER_NAME[tier] ? ` · ${source}` : ''}
                </p>
            </div>
        </li>
    );
}

function EmptyNote({ children }) {
    return <p className="px-4 py-3 text-[14px] text-[var(--ink-3)]">{children}</p>;
}

export default function RuleCheckPanel({ open, onClose, result }) {
    const reduce = useReducedMotion();
    const closeRef = useRef(null);
    const [showSatisfied, setShowSatisfied] = useState(false);

    const unmet = asList(result?.unmet);
    const satisfied = asList(result?.satisfied);
    const conflicts = asList(result?.conflicts);
    const warnings = asList(result?.warnings);
    const unplaced = asList(result?.unplaced);
    const sum = summarize(unmet, satisfied, result?.summary);

    useEffect(() => {
        if (!open) return undefined;
        closeRef.current?.focus();
        const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [open, onClose]);

    const slide = reduce
        ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
        : { initial: { x: 48, opacity: 0 }, animate: { x: 0, opacity: 1 }, exit: { x: 48, opacity: 0 } };

    return (
        <AnimatePresence>
            {open && (
                <Motion.aside
                    key="rule-check-panel"
                    role="complementary"
                    aria-label="규칙 점검"
                    {...slide}
                    transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 34 }}
                    className="fixed bottom-3 right-3 top-3 z-[250] flex w-[420px] max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-[24px] bg-[var(--material)] text-[var(--ink)] shadow-float backdrop-blur-xl backdrop-saturate-150"
                >
                    <header className="flex items-start justify-between gap-4 border-b-[.5px] border-[var(--line)] px-6 pb-4 pt-6">
                        <div className="min-w-0">
                            <h2 className="text-[28px] font-extrabold leading-tight tracking-[-0.03em]">규칙 점검</h2>
                            <p className="mt-1 text-[13px] font-normal text-[var(--danger)]">학생 화면에 띄우지 마세요</p>
                        </div>
                        <button
                            ref={closeRef}
                            type="button"
                            onClick={onClose}
                            aria-label="규칙 점검 닫기"
                            className="btn h-9 shrink-0 px-4 text-[14px]"
                        >
                            닫기
                        </button>
                    </header>

                    <div className="flex-1 overflow-y-auto px-6 py-4">
                        {!result ? (
                            <p className="py-6 text-[14px] text-[var(--ink-2)]">아직 배치 결과가 없어요. 새 자리 배치를 한 뒤에 확인할 수 있어요.</p>
                        ) : (
                            <div className="space-y-5">
                                {sum.total > 0 && (
                                    <div className="flex items-baseline gap-2" aria-hidden="true">
                                        <RollingNumber
                                            value={sum.kept}
                                            className={`text-[40px] font-extrabold leading-none tracking-[-0.03em] ${sum.unmet > 0 ? 'text-[var(--warn)]' : 'text-[var(--ok)]'}`}
                                        />
                                        <span className="text-[20px] font-normal text-[var(--ink-3)]">/ {sum.total}</span>
                                    </div>
                                )}
                                <p className="text-[15px] text-[var(--ink-2)]">
                                    {sum.total === 0
                                        ? '확인할 요청이 없어요.'
                                        : sum.unmet === 0
                                            ? `요청 ${sum.total}개를 모두 지켰어요.`
                                            : `요청 ${sum.total}개 중 ${sum.kept}개를 지켰어요.`}
                                </p>

                                <section aria-label="못 지킨 요청">
                                    <SectionTitle count={unmet.length}>못 지킨 요청</SectionTitle>
                                    {unmet.length === 0
                                        ? <EmptyNote>못 지킨 요청이 없어요.</EmptyNote>
                                        : <ul className="mt-1.5 overflow-hidden rounded-[16px] bg-[var(--surface)] shadow-card">{unmet.map((u, i) => <RequestRow key={`u${i}`} item={u} tone="bad" />)}</ul>}
                                    {unplaced.length > 0 && (
                                        <p className="mt-2 text-[13px] text-[var(--warn)]">
                                            좌석이 없어 앉지 못한 학생: {unplaced.map((s) => s?.name).filter(Boolean).join(', ')}
                                        </p>
                                    )}
                                </section>

                                {conflicts.length > 0 && (
                                    <section aria-label="조정된 충돌">
                                        <SectionTitle count={conflicts.length}>조정된 충돌</SectionTitle>
                                        <ul className="mt-1.5 overflow-hidden rounded-[16px] bg-[var(--surface)] shadow-card">
                                            {conflicts.map((c, i) => (
                                                <li key={`c${i}`} className="border-t-[.5px] border-[var(--line)] px-4 py-3 first:border-t-0">
                                                    <p className="text-[14px] leading-[1.5] break-keep">{c.reason}</p>
                                                    <p className="mt-1 text-[12px] text-[var(--ink-3)]">
                                                        적용: {c.kept} · 제외: {c.dropped}
                                                    </p>
                                                </li>
                                            ))}
                                        </ul>
                                    </section>
                                )}

                                {warnings.length > 0 && (
                                    <section aria-label="경고">
                                        <SectionTitle count={warnings.length}>경고</SectionTitle>
                                        <ul className="mt-1.5 overflow-hidden rounded-[16px] bg-[var(--surface)] shadow-card">
                                            {warnings.map((w, i) => (
                                                <li key={`w${i}`} className="flex gap-3 border-t-[.5px] border-[var(--line)] px-4 py-3 first:border-t-0">
                                                    <span aria-hidden="true" className="mt-[8px] h-[8px] w-[8px] shrink-0 rounded-full bg-[var(--warn)]" />
                                                    <p className="text-[14px] leading-[1.5] text-[var(--ink)] break-keep">{w}</p>
                                                </li>
                                            ))}
                                        </ul>
                                    </section>
                                )}

                                <section aria-label="지킨 요청">
                                    <button
                                        type="button"
                                        onClick={() => setShowSatisfied((v) => !v)}
                                        aria-expanded={showSatisfied}
                                        className="flex w-full items-baseline gap-2 rounded-[8px] px-1 text-left text-[13px] font-medium text-[var(--ink-3)] hover:text-[var(--ink-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
                                    >
                                        <span>지킨 요청</span>
                                        <span className="tabular-nums">{satisfied.length}</span>
                                        <span className="ml-auto">{showSatisfied ? '접기' : '펼치기'}</span>
                                    </button>
                                    {showSatisfied && (
                                        satisfied.length === 0
                                            ? <EmptyNote>지킨 요청이 없어요.</EmptyNote>
                                            : <ul className="mt-1.5 overflow-hidden rounded-[16px] bg-[var(--surface)] shadow-card">{satisfied.map((s, i) => <RequestRow key={`s${i}`} item={s} tone="ok" />)}</ul>
                                    )}
                                </section>
                            </div>
                        )}
                    </div>
                </Motion.aside>
            )}
        </AnimatePresence>
    );
}
