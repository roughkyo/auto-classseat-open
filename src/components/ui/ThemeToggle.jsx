import { useId } from 'react';
import { motion as Motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Monitor, Sun, Moon } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';

const OPTIONS = [
    { value: 'system', label: '시스템', Icon: Monitor },
    { value: 'light', label: '라이트', Icon: Sun },
    { value: 'dark', label: '다크', Icon: Moon },
];

// 설정 모달용 세그먼트 컨트롤(HIG). 선택 표시가 스프링으로 미끄러진다.
export function ThemeToggle() {
    const { mode, setMode } = useTheme();
    const reduce = useReducedMotion();
    const group = useId();

    return (
        <div className="segmented" role="radiogroup" aria-label="화면 모드">
            {OPTIONS.map((opt) => {
                const { value, label } = opt;
                const on = mode === value;
                return (
                    <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => setMode(value)}
                        className="segmented-item"
                    >
                        {on && (
                            <Motion.span
                                layoutId={`theme-thumb-${group}`}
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

// 상단 바용 아이콘 토글: 눌러서 라이트↔다크를 바꾼다(해/달이 회전하며 교체).
export function ThemeIconToggle({ className = '' }) {
    const { resolved, setMode } = useTheme();
    const reduce = useReducedMotion();
    const isDark = resolved === 'dark';
    return (
        <button
            type="button"
            onClick={() => setMode(isDark ? 'light' : 'dark')}
            aria-label={isDark ? '라이트 모드로 바꾸기' : '다크 모드로 바꾸기'}
            className={`icon-btn ${className}`}
        >
            <AnimatePresence mode="wait" initial={false}>
                <Motion.span
                    key={isDark ? 'moon' : 'sun'}
                    className="inline-flex"
                    initial={{ rotate: reduce ? 0 : -90, scale: reduce ? 1 : 0.5, opacity: 0 }}
                    animate={{ rotate: 0, scale: 1, opacity: 1 }}
                    exit={{ rotate: reduce ? 0 : 90, scale: reduce ? 1 : 0.5, opacity: 0 }}
                    transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 30 }}
                >
                    {isDark ? <Moon size={16} strokeWidth={1.75} /> : <Sun size={16} strokeWidth={1.75} />}
                </Motion.span>
            </AnimatePresence>
        </button>
    );
}

export default ThemeToggle;
