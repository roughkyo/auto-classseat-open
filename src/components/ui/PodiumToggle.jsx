import { useId } from 'react';
import { motion as Motion, useReducedMotion } from 'framer-motion';
import { ArrowUpToLine, ArrowDownToLine } from 'lucide-react';

const OPTIONS = [
    { value: 'top', label: '위', Icon: ArrowUpToLine },
    { value: 'bottom', label: '아래', Icon: ArrowDownToLine },
];

// 교탁 위치 세그먼트 컨트롤(HIG). 화면에 그리는 위치만 바꾸고 좌석 데이터는 건드리지 않는다.
export function PodiumToggle({ value, onChange }) {
    const reduce = useReducedMotion();
    const group = useId();
    return (
        <div className="segmented" role="radiogroup" aria-label="교탁 위치">
            {OPTIONS.map((opt) => {
                const { value: v, label } = opt;
                const on = value === v;
                return (
                    <button
                        key={v}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => onChange(v)}
                        className="segmented-item"
                    >
                        {on && (
                            <Motion.span
                                layoutId={`podium-thumb-${group}`}
                                className="segmented-thumb"
                                transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 34 }}
                            />
                        )}
                        <span className="relative z-10 inline-flex items-center gap-1.5">
                            <opt.Icon size={14} strokeWidth={1.75} aria-hidden="true" />
                            {label}
                        </span>
                    </button>
                );
            })}
        </div>
    );
}

export default PodiumToggle;
