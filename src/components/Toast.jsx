import React, { useEffect } from 'react';
import { motion as Motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';
import { useToastStore } from '../lib/toastStore';
import { cn } from '../lib/utils';

const STYLES = {
    success: { icon: CheckCircle2, box: 'border-emerald-200 bg-white', badge: 'bg-emerald-500', ms: 4000 },
    error: { icon: AlertCircle, box: 'border-red-200 bg-white', badge: 'bg-red-500', ms: 7000 },
    info: { icon: Info, box: 'border-indigo-200 bg-white', badge: 'bg-indigo-500', ms: 4000 },
    warning: { icon: AlertTriangle, box: 'border-amber-200 bg-white', badge: 'bg-amber-500', ms: 4000 },
};

function ToastItem({ id, type, message }) {
    const dismiss = useToastStore((s) => s.dismiss);
    const style = STYLES[type] || STYLES.info;
    const Icon = style.icon;

    useEffect(() => {
        const timer = setTimeout(() => dismiss(id), style.ms);
        return () => clearTimeout(timer);
    }, [id, dismiss, style.ms]);

    return (
        <Motion.div
            layout
            initial={{ opacity: 0, x: 40, scale: 0.95 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 40, scale: 0.95 }}
            role={type === 'error' ? 'alert' : 'status'}
            className={cn(
                'pointer-events-auto flex items-start gap-3 w-80 rounded-2xl border-2 p-3.5 shadow-2xl shadow-slate-900/10',
                style.box
            )}
        >
            <span className={cn('mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-white', style.badge)}>
                <Icon size={16} />
            </span>
            <p className="flex-1 text-sm font-bold leading-snug text-gray-800 break-words">{message}</p>
            <button
                type="button"
                onClick={() => dismiss(id)}
                aria-label="알림 닫기"
                className="shrink-0 rounded-lg p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600"
            >
                <X size={14} />
            </button>
        </Motion.div>
    );
}

export function ToastViewport() {
    const toasts = useToastStore((s) => s.toasts);
    return (
        <div className="pointer-events-none fixed bottom-14 right-5 z-[300] flex flex-col items-end gap-2">
            <AnimatePresence initial={false}>
                {toasts.map((t) => (
                    <ToastItem key={t.id} {...t} />
                ))}
            </AnimatePresence>
        </div>
    );
}
