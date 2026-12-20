import { AnimatePresence, motion as Motion, useReducedMotion } from 'framer-motion';

// 숫자가 바뀔 때 아래→위로 굴러 올라가는 표시. tabular-nums라 자릿수 폭이 흔들리지 않는다.
// 자릿수마다 따로 굴려서 바뀐 자리만 움직인다.
export function RollingNumber({ value, className = '' }) {
    const reduce = useReducedMotion();
    const text = String(value ?? '');
    const chars = [...text];
    return (
        <span
            className={`inline-flex overflow-hidden align-bottom tabular-nums ${className}`}
            style={{ lineHeight: 1.2 }}
            aria-label={text}
            role="text"
        >
            {chars.map((ch, i) => {
                const fromEnd = chars.length - i; // 오른쪽 기준 자리 키: 자릿수가 늘어도 같은 자리가 유지된다
                return (
                    <span key={`d${fromEnd}`} aria-hidden="true" className="relative inline-block">
                        <AnimatePresence mode="popLayout" initial={false}>
                            <Motion.span
                                key={ch}
                                className="inline-block"
                                initial={{ y: reduce ? 0 : '100%', opacity: reduce ? 1 : 0 }}
                                animate={{ y: 0, opacity: 1 }}
                                exit={{ y: reduce ? 0 : '-100%', opacity: 0 }}
                                transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 32 }}
                            >
                                {ch}
                            </Motion.span>
                        </AnimatePresence>
                    </span>
                );
            })}
        </span>
    );
}

export default RollingNumber;
