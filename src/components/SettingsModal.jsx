import React, { useState, useEffect, useMemo } from 'react';
import { motion as Motion, useReducedMotion } from 'framer-motion';
import { X, Eye, EyeOff, Loader2 } from 'lucide-react';
import { api, ApiError, validateApiUrl, validateToken } from '../services/api';
import { useStore } from '../store';
import { toast } from '../lib/toastStore';
import { cn } from '../lib/utils';
import { ThemeToggle } from './ui/ThemeToggle';

// 부모가 열릴 때만 마운트한다: {show && <SettingsModal onClose onSaved />}
export function SettingsModal({ onClose, onSaved }) {
    const reduceMotion = useReducedMotion();
    const [apiUrl, setApiUrl] = useState(() => api.getSettings()?.apiUrl || '');
    const [token, setToken] = useState(() => api.getSettings()?.token || '');
    const [sheetUrl, setSheetUrl] = useState(() => api.getSettings()?.sheetUrl || '');
    const [showToken, setShowToken] = useState(false);
    const [touched, setTouched] = useState({ apiUrl: false, token: false });
    const [testing, setTesting] = useState(false);
    const [testResult, setTestResult] = useState(null); // { ok, message }
    const [saving, setSaving] = useState(false);

    const urlError = useMemo(() => validateApiUrl(apiUrl.trim()), [apiUrl]);
    const tokenError = useMemo(() => validateToken(token.trim()), [token]);
    const canSubmit = !urlError && !tokenError;

    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const handleTest = async () => {
        setTouched({ apiUrl: true, token: true });
        if (!canSubmit) return;
        setTesting(true);
        setTestResult(null);
        try {
            const info = await api.ping({ apiUrl: apiUrl.trim(), token: token.trim() });
            setTestResult({ ok: true, message: `연결 성공: 학생 ${info?.studentCount ?? 0}명` });
        } catch (e) {
            setTestResult({ ok: false, message: e instanceof ApiError ? e.message : '연결 테스트 중 알 수 없는 오류가 발생했어요.' });
        } finally {
            setTesting(false);
        }
    };

    const handleSave = () => {
        setTouched({ apiUrl: true, token: true });
        if (!canSubmit) return;
        setSaving(true);
        try {
            api.saveSettings({ apiUrl: apiUrl.trim(), token: token.trim(), sheetUrl: sheetUrl.trim() });
            toast.success('설정을 저장했어요');
            onSaved?.();
            onClose?.();
        } catch (e) {
            toast.error(e instanceof ApiError ? e.message : '설정을 저장하지 못했어요.');
        } finally {
            setSaving(false);
        }
    };

    const handleClearData = () => {
        if (!window.confirm('이 기기에 저장된 설정(웹앱 주소·토큰)과 배치 기록을 모두 지웁니다.\n시트의 데이터는 지워지지 않아요. 계속할까요?')) return;
        useStore.getState().clearAllData();
        toast.info('이 기기의 데이터를 모두 지웠어요');
        onSaved?.();
        onClose?.();
    };

    const openSheet = sheetUrl.trim().startsWith('https://docs.google.com/spreadsheets/');
    const showUrlError = touched.apiUrl && urlError;
    const showTokenError = touched.token && tokenError;

    return (
        <Motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.15 }}
            className="modal-backdrop"
            onClick={onClose}
        >
            <Motion.div
                role="dialog"
                aria-modal="true"
                aria-labelledby="settings-title"
                initial={{ opacity: 0, y: reduceMotion ? 0 : 14, scale: reduceMotion ? 1 : 0.96, rotateX: reduceMotion ? 0 : 6 }}
                animate={{ opacity: 1, y: 0, scale: 1, rotateX: 0 }}
                transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 32 }}
                className="modal"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="modal-head">
                    <div>
                        <h2 id="settings-title" className="modal-title">설정</h2>
                        <p className="modal-sub">웹앱 주소와 API 토큰을 입력하면 내 시트와 연결돼요.</p>
                    </div>
                    <button type="button" onClick={onClose} aria-label="설정 닫기" className="icon-btn">
                        <X size={16} strokeWidth={2} />
                    </button>
                </div>

                <div className="modal-body space-y-5">
                    <div>
                        <label htmlFor="settings-api-url" className="field-label">웹앱 URL</label>
                        <input
                            id="settings-api-url"
                            type="text"
                            value={apiUrl}
                            onChange={(e) => { setApiUrl(e.target.value); setTestResult(null); }}
                            onBlur={() => setTouched((t) => ({ ...t, apiUrl: true }))}
                            placeholder="https://script.google.com/macros/s/…/exec"
                            autoComplete="off"
                            spellCheck={false}
                            aria-invalid={!!showUrlError}
                            className="input"
                        />
                        {showUrlError ? (
                            <p className="field-error">{urlError}</p>
                        ) : (
                            <p className="field-hint">Apps Script에서 웹앱으로 배포한 뒤 나온 주소(…/exec)를 붙여 넣으세요.</p>
                        )}
                    </div>

                    <div>
                        <label htmlFor="settings-token" className="field-label">API 토큰</label>
                        <div className="relative">
                            <input
                                id="settings-token"
                                type={showToken ? 'text' : 'password'}
                                value={token}
                                onChange={(e) => { setToken(e.target.value); setTestResult(null); }}
                                onBlur={() => setTouched((t) => ({ ...t, token: true }))}
                                placeholder="시트 메뉴 ClassSeat > API 토큰 발급에서 받은 값"
                                autoComplete="off"
                                spellCheck={false}
                                aria-invalid={!!showTokenError}
                                className="input pr-11"
                            />
                            <button
                                type="button"
                                onClick={() => setShowToken((v) => !v)}
                                aria-label={showToken ? '토큰 가리기' : '토큰 보기'}
                                className="icon-btn absolute right-1 top-1/2 -translate-y-1/2"
                            >
                                {showToken ? <EyeOff size={16} strokeWidth={1.5} /> : <Eye size={16} strokeWidth={1.5} />}
                            </button>
                        </div>
                        {showTokenError && <p className="field-error">{tokenError}</p>}
                    </div>

                    <div>
                        <label htmlFor="settings-sheet-url" className="field-label">
                            시트 주소 <span className="font-normal text-ink-3">(선택)</span>
                        </label>
                        <input
                            id="settings-sheet-url"
                            type="text"
                            value={sheetUrl}
                            onChange={(e) => setSheetUrl(e.target.value)}
                            placeholder="https://docs.google.com/spreadsheets/d/…"
                            autoComplete="off"
                            spellCheck={false}
                            className="input"
                        />
                        {openSheet && (
                            <a
                                href={sheetUrl.trim()}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-2 inline-block text-[13px] font-medium text-accent underline underline-offset-2"
                            >
                                시트 열기
                            </a>
                        )}
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <button type="button" onClick={handleTest} disabled={testing} className="btn btn-md">
                            {testing && <Loader2 size={14} className="animate-spin" />}
                            {testing ? '확인하는 중…' : '연결 테스트'}
                        </button>
                        {testResult && (
                            <p
                                role={testResult.ok ? 'status' : 'alert'}
                                className={cn('text-[13px] font-medium', testResult.ok ? 'text-ok' : 'text-danger')}
                            >
                                {testResult.message}
                            </p>
                        )}
                    </div>

                    <div className="flex items-center justify-between gap-4 rounded-[16px] bg-[var(--surface)] px-4 py-3 shadow-card">
                        <span className="text-[15px] font-medium">화면 모드</span>
                        <ThemeToggle />
                    </div>

                    <div className="border-t border-line pt-5">
                        <p className="text-[14px] font-semibold">공용 컴퓨터를 썼다면</p>
                        <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
                            웹앱 주소와 토큰, 배치 기록이 이 브라우저에 남아 있어요. 사용을 마친 뒤 지워 주세요. 시트의 데이터는 그대로예요.
                        </p>
                        <button type="button" onClick={handleClearData} className="btn btn-danger mt-3">
                            이 기기 데이터 모두 지우기
                        </button>
                    </div>
                </div>

                <div className="modal-foot">
                    <button type="button" onClick={onClose} className="btn btn-md">취소</button>
                    <button type="button" onClick={handleSave} disabled={!canSubmit || saving} className="btn btn-primary btn-md">
                        저장하고 적용하기
                    </button>
                </div>
            </Motion.div>
        </Motion.div>
    );
}
