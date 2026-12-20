import { useCallback, useSyncExternalStore } from 'react';

// 화면 모드: 'system' | 'light' | 'dark'. 선택은 localStorage에 저장하고 <html data-theme>에 반영한다.
const KEY = 'classseat_theme';
const MODES = ['system', 'light', 'dark'];
const THEME_COLORS = { light: '#F2F4F8', dark: '#1C1C1E' };

const listeners = new Set();
let mode = 'system';

function readStored() {
    try {
        const v = localStorage.getItem(KEY);
        return MODES.includes(v) ? v : 'system';
    } catch {
        return 'system';
    }
}

function systemTheme() {
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function resolveTheme(m = mode) {
    return m === 'system' ? systemTheme() : m;
}

function apply(animate) {
    const root = document.documentElement;
    const resolved = resolveTheme();
    if (root.dataset.theme === resolved) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (animate && !reduce) {
        root.classList.add('theme-anim');
        window.setTimeout(() => root.classList.remove('theme-anim'), 320);
    }
    root.dataset.theme = resolved;
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
        meta = document.createElement('meta');
        meta.name = 'theme-color';
        document.head.appendChild(meta);
    }
    meta.content = THEME_COLORS[resolved];
}

// 첫 화면 깜빡임을 줄이려고 main.jsx 맨 위에서 동기로 부른다(로컬판 CSP가 인라인 스크립트를 막으므로 index.html에 쓰지 않는다).
export function initTheme() {
    mode = readStored();
    apply(false);
    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (mode === 'system') { apply(true); listeners.forEach((l) => l()); }
    });
}

function setMode(next) {
    if (!MODES.includes(next)) return;
    mode = next;
    try { localStorage.setItem(KEY, next); } catch { /* 저장 불가여도 이번 화면에는 적용 */ }
    apply(true);
    listeners.forEach((l) => l());
}

const subscribe = (cb) => { listeners.add(cb); return () => listeners.delete(cb); };
const getSnapshot = () => mode;

export function useTheme() {
    const current = useSyncExternalStore(subscribe, getSnapshot, () => 'system');
    const set = useCallback((m) => setMode(m), []);
    return { mode: current, resolved: resolveTheme(current), setMode: set };
}
