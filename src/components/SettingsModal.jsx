import React, { useState, useEffect, useMemo } from 'react';
import { motion as Motion } from 'framer-motion';
import {
    X, Settings, Link2, KeyRound, Save, CheckCircle2, AlertCircle, ExternalLink,
    Eye, EyeOff, Plug, Loader2, Trash2, ShieldAlert
} from 'lucide-react';
import { api, ApiError, validateApiUrl, validateToken } from '../services/api';
import { useStore } from '../store';
import { toast } from '../lib/toastStore';
import { cn } from '../lib/utils';

// 부모가 열릴 때만 마운트한다: {show && <SettingsModal onClose onSaved />}
export function SettingsModal({ onClose, onSaved }) {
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
            className="fixed inset-0 z-[200] bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-8"
            onClick={onClose}
        >
            <Motion.div
                role="dialog"
                aria-modal="true"
                aria-label="시스템 설정"
                initial={{ scale: 0.92, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                className="bg-white w-full max-w-2xl rounded-[2.5rem] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="p-8 bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 text-white flex justify-between items-center">
                    <div>
                        <h2 className="text-3xl font-black flex items-center gap-3">
                            <Settings size={32} />
                            시스템 설정
                        </h2>
                        <p className="text-sm opacity-80 font-medium tracking-tight mt-2">
                            웹앱 주소와 API 토큰을 입력하면 내 시트와 연결돼요.
                        </p>
                    </div>
                    <button type="button" onClick={onClose} aria-label="설정 닫기" className="p-3 hover:bg-white/20 rounded-full transition-colors">
                        <X size={24} />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-8 space-y-7">
                    {/* 웹앱 URL */}
                    <div>
                        <label htmlFor="settings-api-url" className="flex items-center gap-2 mb-2 px-1 text-sm font-black text-gray-800">
                            <ExternalLink size={18} className="text-purple-600" /> 웹앱 URL
                        </label>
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
                            className={cn(
                                'w-full px-5 py-4 border-2 rounded-2xl focus:outline-none transition-all text-sm font-medium bg-gray-50/50',
                                showUrlError ? 'border-red-300 focus:border-red-500' : 'border-gray-100 focus:border-purple-500'
                            )}
                        />
                        {showUrlError ? (
                            <p className="text-xs text-red-600 mt-2 px-1 font-bold flex items-center gap-1"><AlertCircle size={14} /> {urlError}</p>
                        ) : (
                            <p className="text-[11px] text-gray-400 mt-2 px-1">Apps Script에서 웹앱으로 배포한 뒤 나온 주소(…/exec)를 붙여 넣으세요.</p>
                        )}
                    </div>

                    {/* 토큰 */}
                    <div>
                        <label htmlFor="settings-token" className="flex items-center gap-2 mb-2 px-1 text-sm font-black text-gray-800">
                            <KeyRound size={18} className="text-indigo-600" /> API 토큰
                        </label>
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
                                className={cn(
                                    'w-full pl-5 pr-14 py-4 border-2 rounded-2xl focus:outline-none transition-all text-sm font-medium bg-gray-50/50',
                                    showTokenError ? 'border-red-300 focus:border-red-500' : 'border-gray-100 focus:border-indigo-500'
                                )}
                            />
                            <button
                                type="button"
                                onClick={() => setShowToken((v) => !v)}
                                aria-label={showToken ? '토큰 가리기' : '토큰 보기'}
                                className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-xl text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                            >
                                {showToken ? <EyeOff size={18} /> : <Eye size={18} />}
                            </button>
                        </div>
                        {showTokenError && (
                            <p className="text-xs text-red-600 mt-2 px-1 font-bold flex items-center gap-1"><AlertCircle size={14} /> {tokenError}</p>
                        )}
                    </div>

                    {/* 시트 주소 */}
                    <div>
                        <label htmlFor="settings-sheet-url" className="flex items-center gap-2 mb-2 px-1 text-sm font-black text-gray-800">
                            <Link2 size={18} className="text-blue-600" /> 시트 주소 <span className="text-xs font-bold text-gray-400">(선택)</span>
                        </label>
                        <input
                            id="settings-sheet-url"
                            type="text"
                            value={sheetUrl}
                            onChange={(e) => setSheetUrl(e.target.value)}
                            placeholder="https://docs.google.com/spreadsheets/d/…"
                            autoComplete="off"
                            spellCheck={false}
                            className="w-full px-5 py-4 border-2 border-gray-100 rounded-2xl focus:border-blue-500 focus:outline-none transition-all text-sm font-medium bg-gray-50/50"
                        />
                        {openSheet && (
                            <a
                                href={sheetUrl.trim()}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 mt-2 px-1 font-bold"
                            >
                                <ExternalLink size={12} /> 시트 열기
                            </a>
                        )}
                    </div>

                    {/* 연결 테스트 */}
                    <div className="flex items-center gap-3 flex-wrap">
                        <button
                            type="button"
                            onClick={handleTest}
                            disabled={testing}
                            className="px-5 py-3 bg-white text-indigo-700 border-2 border-indigo-200 hover:border-indigo-400 rounded-2xl font-black text-sm flex items-center gap-2 transition-all active:scale-95 disabled:opacity-50"
                        >
                            {testing ? <Loader2 size={16} className="animate-spin" /> : <Plug size={16} />}
                            {testing ? '확인하는 중…' : '연결 테스트'}
                        </button>
                        {testResult && (
                            <div
                                role={testResult.ok ? 'status' : 'alert'}
                                className={cn(
                                    'flex items-center gap-2 text-sm font-bold px-4 py-2.5 rounded-2xl border-2',
                                    testResult.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-red-50 border-red-200 text-red-700'
                                )}
                            >
                                {testResult.ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                                {testResult.message}
                            </div>
                        )}
                    </div>

                    {/* 위험 구역 */}
                    <div className="rounded-3xl border-2 border-red-100 bg-red-50/40 p-5">
                        <div className="flex items-start gap-3">
                            <ShieldAlert size={22} className="text-red-500 shrink-0 mt-0.5" />
                            <div className="flex-1">
                                <p className="text-sm font-black text-red-700">공용 컴퓨터를 썼다면</p>
                                <p className="text-xs text-red-600/80 mt-1 leading-relaxed font-medium">
                                    웹앱 주소와 토큰, 배치 기록이 이 브라우저에 남아 있어요. 사용을 마친 뒤 지워 주세요. 시트의 데이터는 그대로예요.
                                </p>
                                <button
                                    type="button"
                                    onClick={handleClearData}
                                    className="mt-3 px-4 py-2.5 bg-white text-red-600 border-2 border-red-200 hover:bg-red-500 hover:text-white hover:border-red-500 rounded-xl font-black text-xs flex items-center gap-2 transition-all active:scale-95"
                                >
                                    <Trash2 size={14} /> 이 기기 데이터 모두 지우기
                                </button>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="p-8 bg-gray-50 border-t flex justify-end gap-3">
                    <button type="button" onClick={onClose} className="px-6 py-3 bg-white text-gray-600 border border-gray-200 rounded-xl font-bold hover:bg-gray-100 transition-all">취소</button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={!canSubmit || saving}
                        className="px-10 py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:shadow-lg hover:shadow-blue-200 text-white rounded-xl font-black transition-all active:scale-95 disabled:opacity-30 flex items-center gap-2"
                    >
                        <Save size={18} /> 저장하고 적용하기
                    </button>
                </div>
            </Motion.div>
        </Motion.div>
    );
}
