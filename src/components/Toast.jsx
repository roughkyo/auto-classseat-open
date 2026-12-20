import React, { useEffect } from 'react';
import { motion as Motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { useToastStore } from '../lib/toastStore';
import { cn } from '../lib/utils';

// 상태는 왼쪽 4px 막대 색으로만 알린다(아이콘·배지 없음).
const STYLES = {
    success: { bar: 'bg-ok', ms: 4000 },
    error: { bar: 'bg-danger', ms: 7000 },
    info: { bar: 'bg-accent', ms: 4000 },
    warning: { bar: 'bg-warn', ms: 4000 },
};

function ToastItem({ id, type, message }) {
    const dismiss = useToastStore((s) => s.dismiss);
    const reduceMotion = useReducedMotion();
    const style = STYLES[type] || STYLES.info;

    useEffect(() => {
        const timer = setTimeout(() => dismiss(id), style.ms);
        return () => clearTimeout(timer);
    }, [id, dismiss, style.ms]);

    const offset = reduceMotion ? 0 : 8;

    return (
        <Motion.div
            layout={!reduceMotion}
            initial={{ opacity: 0, y: offset * 2, scale: reduceMotion ? 1 : 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: offset, scale: reduceMotion ? 1 : 0.98 }}
            transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 34 }}
            role={type === 'error' ? 'alert' : 'status'}
            className="pointer-events-auto relative flex w-[360px] max-w-[calc(100vw-48px)] items-start gap-3 overflow-hidden rounded-[16px] bg-[var(--material)] py-3 pl-5 pr-2 shadow-float backdrop-blur-xl backdrop-saturate-150"
        >
            <span className={cn('absolute inset-y-3 left-2.5 w-1 rounded-full', style.bar)} aria-hidden="true" />
            <p className="flex-1 break-words text-[15px] font-medium leading-snug text-ink">{message}</p>
            <button
                type="button"
                onClick={() => dismiss(id)}
                aria-label="알림 닫기"
                className="icon-btn -my-1 h-7 w-7 shrink-0"
            >
                <X size={14} strokeWidth={1.5} />
            </button>
        </Motion.div>
    );
}

export function ToastViewport() {
    const toasts = useToastStore((s) => s.toasts);
    return (
        <div className="pointer-events-none fixed bottom-12 right-6 z-[300] flex flex-col items-end gap-2">
            <AnimatePresence initial={false}>
                {toasts.map((t) => (
                    <ToastItem key={t.id} {...t} />
                ))}
            </AnimatePresence>
        </div>
    );
}
