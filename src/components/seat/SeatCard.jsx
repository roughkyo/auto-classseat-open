import React, { useRef } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Lock } from 'lucide-react';
import { cn } from '../../lib/utils';
import {
    motion as Motion, AnimatePresence, useReducedMotion,
    useMotionValue, useSpring, useMotionTemplate,
} from 'framer-motion';
// Blender로 렌더한 책상 이미지(tools/blender/render_desks.py). 라이트/다크 두 장을 겹쳐 두고 CSS로 전환한다.
import woodLight from '../../assets/desks/desk-wood.webp';
import woodDark from '../../assets/desks/desk-wood-dark.webp';
import maleLight from '../../assets/desks/desk-m.webp';
import maleDark from '../../assets/desks/desk-m-dark.webp';
import femaleLight from '../../assets/desks/desk-f.webp';
import femaleDark from '../../assets/desks/desk-f-dark.webp';

const DESK_IMG = {
    wood: { light: woodLight, dark: woodDark },
    m: { light: maleLight, dark: maleDark },
    f: { light: femaleLight, dark: femaleDark },
};

// 이름 길이에 따라 글자 크기를 줄여 칸 안에 한 줄로 담는다(기본 20px, 프로젝터에서 읽히는 크기).
function nameSize(name = '') {
    // 성까지 포함한 전체 이름이 말줄임 없이 한 줄에 다 보이도록 길이에 맞춰 줄인다(상판 안쪽 폭 약 92px)
    const len = [...String(name)].length;
    if (len <= 3) return 20;
    if (len === 4) return 18;
    if (len === 5) return 16;
    return Math.max(10, Math.floor(92 / len));
}

const TILT_MAX = 8; // 마우스 위치에 따른 기울기 최대 각도(°)
const SPRING = { stiffness: 260, damping: 22, mass: 0.6 };

// 좌석 = 학교 책상. 렌더 이미지(.desk-img)를 깔고 그 위 상판 윗면(.desk-top)에 번호·이름을 올린다.
// 빈 자리만 CSS 점선 윤곽(index.css의 .desk.is-empty). 이미지는 같은 출처 import라 html2canvas 저장에도 나온다.
export function SeatCard({
    id, student, seatNumber, isFixed, onToggleFix,
    isSelected, designation, onClick, isCovered, onReveal, noteLabel
}) {
    const reduceMotion = useReducedMotion();
    const { attributes, listeners, setNodeRef, transform, transition, isDragging, isOver } = useSortable({
        id,
        disabled: false
    });

    // 틸트: 마우스 위치 → 스프링 회전. 정지 상태(0°)에서는 transform이 none이 된다.
    const rx = useSpring(0, SPRING);
    const ry = useSpring(0, SPRING);
    const px = useMotionValue(50);
    const py = useMotionValue(50);
    const hlOpacity = useSpring(0, { stiffness: 200, damping: 26 });
    const hlBg = useMotionTemplate`radial-gradient(circle at ${px}% ${py}%, var(--neu-hl), transparent 62%)`;
    const outerRef = useRef(null);

    const setRefs = (node) => {
        outerRef.current = node;
        setNodeRef(node);
    };

    const handlePointerMove = (e) => {
        if (reduceMotion || isDragging || e.pointerType !== 'mouse' || e.buttons) return;
        const rect = outerRef.current?.getBoundingClientRect();
        if (!rect || rect.width === 0) return;
        const nx = (e.clientX - rect.left) / rect.width;  // 0~1
        const ny = (e.clientY - rect.top) / rect.height;
        ry.set((nx - 0.5) * 2 * TILT_MAX);
        rx.set(-(ny - 0.5) * 2 * TILT_MAX);
        px.set(nx * 100);
        py.set(ny * 100);
        hlOpacity.set(1);
    };
    const resetTilt = () => {
        rx.set(0);
        ry.set(0);
        hlOpacity.set(0);
    };

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 50 : (isSelected ? 40 : 'auto'),
    };

    const handleContainerClick = () => {
        if (isCovered && student) {
            onReveal?.(id);
        } else {
            onClick?.(id);
        }
    };

    const handleKeyDown = (e) => {
        if (e.target !== e.currentTarget) return; // 안쪽 고정 버튼의 키 입력은 무시
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleContainerClick();
        }
    };

    const ariaLabel = isCovered && student
        ? `${seatNumber}번 좌석 (가려짐, 눌러서 공개)`
        : `${seatNumber}번 좌석 ${student ? student.name : '빈 좌석'}`;

    const covered = !!(isCovered && student);
    const empty = !student;
    const variant = covered ? 'wood' : student?.gender === '남' ? 'm' : student?.gender === '여' ? 'f' : 'wood';
    const imgs = DESK_IMG[variant];
    const designLabel = designation === '남' ? '남학생석' : designation === '여' ? '여학생석' : null;
    const fade = reduceMotion ? { duration: 0 } : { duration: 0.18, ease: [0.2, 0.7, 0.2, 1] };

    return (
        <div
            ref={setRefs}
            style={style}
            onClick={handleContainerClick}
            onPointerMove={handlePointerMove}
            onPointerLeave={resetTilt}
            onPointerDown={resetTilt}
            className="h-full w-full cursor-pointer rounded-[14px] outline-none focus-visible:ring-[3px] focus-visible:ring-accent focus-visible:ring-offset-2"
            {...(student && !isCovered ? { ...attributes, ...listeners } : {})}
            role="button"
            tabIndex={0}
            aria-label={ariaLabel}
            aria-pressed={!!isSelected}
            onKeyDown={handleKeyDown}
        >
            <Motion.div
                className={cn(
                    'desk',
                    empty && 'is-empty',
                    covered && 'is-covered',
                    isSelected && !isDragging && 'is-sel',
                    isDragging && 'is-lifted',
                    isOver && !isDragging && 'is-over',
                    isFixed && student && !covered && 'is-fixed',
                    student?.gender === '남' && !covered && 'is-m',
                    student?.gender === '여' && !covered && 'is-f'
                )}
                style={{ rotateX: rx, rotateY: ry, transformPerspective: 800 }}
                animate={{ scale: isDragging ? 1.06 : 1 }}
                transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 450, damping: 32 }}
            >
                {empty ? (
                    <>
                        <span className="desk-floor" aria-hidden="true" />
                        <span className="desk-leg desk-leg-l" aria-hidden="true" />
                        <span className="desk-leg desk-leg-r" aria-hidden="true" />
                        <span className="desk-drawer" aria-hidden="true" />
                    </>
                ) : (
                    <span className="desk-body" aria-hidden="true">
                        <img className="desk-img desk-img-light" src={imgs.light} alt="" draggable={false} />
                        <img className="desk-img desk-img-dark" src={imgs.dark} alt="" draggable={false} />
                        {covered && <span className="desk-cloth" />}
                    </span>
                )}

                <div className="desk-top">
                    {/* 상판 위 빛 반사: 커서를 따라간다(정지 시 투명) */}
                    <Motion.span
                        className="desk-hl"
                        aria-hidden="true"
                        style={{ background: hlBg, opacity: hlOpacity }}
                    />

                    <AnimatePresence mode="wait" initial={false}>
                        {covered ? (
                            <Motion.div
                                key="covered"
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={fade}
                                className="absolute inset-0 flex flex-col items-center justify-center text-white"
                            >
                                <span className="text-[24px] font-extrabold leading-none">{seatNumber}</span>
                                <span className="mt-1 text-[11px] font-medium text-white/85">눌러서 공개</span>
                            </Motion.div>
                        ) : (
                            <Motion.div
                                key={`open-${student?.id ?? 'empty'}`}
                                initial={{ opacity: 0, y: reduceMotion ? 0 : 3 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0 }}
                                transition={fade}
                                className="absolute inset-0 flex flex-col items-center justify-center pt-[13px]"
                            >
                                {/* 윗줄: 번호(각인) · 지정 라벨 · 성별 점 · 고정 */}
                                <div className="absolute inset-x-[9px] top-[5px] flex items-center justify-between gap-1">
                                    <div className="flex min-w-0 items-baseline gap-1.5">
                                        <span
                                            className={cn('text-[11px] font-bold leading-none', empty && 'text-ink-3')}
                                            style={empty ? undefined : { color: 'var(--desk-ink-2)', textShadow: '0 1px 0 var(--desk-glow)' }}
                                        >
                                            {seatNumber}
                                        </span>
                                        {designLabel && (
                                            <span
                                                className="truncate text-[11px] font-semibold leading-none"
                                                style={{ color: 'var(--desk-ink-2)' }}
                                            >
                                                {designLabel}
                                            </span>
                                        )}
                                    </div>
                                    {student && (
                                        <div className="flex items-center gap-1.5">
                                            {(student.gender === '남' || student.gender === '여') && (
                                                <span
                                                    className={cn('dot', student.gender === '남' ? 'dot-m' : 'dot-f')}
                                                    title={student.gender}
                                                    aria-hidden="true"
                                                />
                                            )}
                                            <button
                                                type="button"
                                                aria-label={isFixed ? `${seatNumber}번 좌석 고정 해제` : `${seatNumber}번 좌석 고정`}
                                                aria-pressed={!!isFixed}
                                                onClick={(e) => { e.stopPropagation(); onToggleFix?.(id); }}
                                                onPointerDown={(e) => e.stopPropagation()}
                                                className={cn(
                                                    'flex h-4 w-4 items-center justify-center rounded-sm transition-opacity',
                                                    isFixed ? 'opacity-100' : 'opacity-45 hover:opacity-100'
                                                )}
                                                style={{ color: 'var(--desk-ink)' }}
                                            >
                                                <Lock size={12} strokeWidth={isFixed ? 2.25 : 1.75} />
                                            </button>
                                        </div>
                                    )}
                                </div>

                                {student ? (
                                    <div className="flex max-w-full flex-col items-center px-1">
                                        <div
                                            className="whitespace-nowrap font-extrabold"
                                            style={{ fontSize: noteLabel ? Math.min(18, nameSize(student.name)) : nameSize(student.name), lineHeight: noteLabel ? 1.0 : 1.15, paddingBottom: noteLabel ? 1 : 2, color: 'var(--desk-ink)', textShadow: '0 1px 0 var(--desk-glow)' }}
                                        >
                                            {student.name}
                                        </div>
                                        {noteLabel && <span className="desk-note">{noteLabel}</span>}
                                    </div>
                                ) : (
                                    <span className="mt-2 text-[12px] font-medium text-ink-3">빈 자리</span>
                                )}
                            </Motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </Motion.div>
        </div>
    );
}
