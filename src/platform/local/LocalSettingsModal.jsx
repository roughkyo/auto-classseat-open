import React, { useState, useEffect, useCallback } from 'react';
import { motion as Motion } from 'framer-motion';
import {
    X, Settings, FileSpreadsheet, RefreshCw, CheckCircle2, AlertCircle, Loader2, Trash2, ShieldAlert
} from 'lucide-react';
import { api, ApiError, STUDENT_FILE_NAME, RECORDS_FILE_NAME } from './excelApi';
import { useStore } from '../../store';
import { toast } from '../../lib/toastStore';
import { cn } from '../../lib/utils';

// 부모가 열릴 때만 마운트한다: {show && <SettingsModal onClose onSaved />}
export function SettingsModal({ onClose, onSaved }) {
    const [status, setStatus] = useState(null); // 서버가 알려 준 파일 상태
    const [checking, setChecking] = useState(true);
    const [error, setError] = useState(null); // 실패 안내 문구
    const [errorCode, setErrorCode] = useState(null);
    const [pingInfo, setPingInfo] = useState(null); // ping 성공 결과(학생 수)

    const check = useCallback(async () => {
        setChecking(true);
        setError(null);
        setErrorCode(null);
        setPingInfo(null);
        setStatus(null);
        try {
            const st = await api.getStatus();
            setStatus(st);
            // 학생 파일이 있으면 실제로 읽히는지까지 확인한다.
            if (st.studentFile) setPingInfo(await api.ping());
        } catch (e) {
            setError(e instanceof ApiError ? e.message : '상태를 확인하지 못했어요.');
            setErrorCode(e instanceof ApiError ? e.code : 'UNKNOWN');
        } finally {
            setChecking(false);
        }
    }, []);

    useEffect(() => {
        check();
    }, [check]);

    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);

    const handleClearData = () => {
        if (!window.confirm('이 기기에 저장된 배치 기록을 모두 지웁니다.\n학생명렬.xlsx와 자리배치_기록.xlsx는 지워지지 않아요. 계속할까요?')) return;
        useStore.getState().clearAllData();
        toast.info('이 기기의 데이터를 모두 지웠어요');
        onSaved?.();
        onClose?.();
    };

    // 서버가 응답했으면 status가 있다. 학생 파일이 읽혀야(pingInfo) 초록 '연결됨'.
    const serverUp = !!status;
    const noStudentFile = serverUp && !status.studentFile;
    const connected = serverUp && !!pingInfo;
    const tone = connected ? 'ok' : noStudentFile ? 'warn' : 'bad';
    const message = connected
        ? `연결됐어요 · 학생 ${pingInfo.studentCount}명`
        : noStudentFile
            ? `프로그램은 실행 중이지만 ${STUDENT_FILE_NAME}이 없어요`
            : error;
    const rows = [
        { label: '학생 파일', value: status ? (status.studentFile || `${STUDENT_FILE_NAME} 없음`) : '-', ok: !!status?.studentFile && !errorCode },
        {
            label: '기록 파일',
            value: status ? `${status.recordsFile}${status.recordsExists ? '' : ' (첫 저장 때 만들어져요)'}` : RECORDS_FILE_NAME,
            ok: !!status,
        },
    ];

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
                            이 컴퓨터의 엑셀 파일을 쓰는 로컬판이에요. 따로 입력할 설정은 없어요.
                        </p>
                    </div>
                    <button type="button" onClick={onClose} aria-label="설정 닫기" className="p-3 hover:bg-white/20 rounded-full transition-colors">
                        <X size={24} />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-8 space-y-7">
                    <div>
                        <div className="flex items-center gap-2 mb-3 px-1 text-sm font-black text-gray-800">
                            <FileSpreadsheet size={18} className="text-emerald-600" /> 파일 정보
                        </div>
                        <dl className="rounded-2xl border-2 border-gray-100 divide-y divide-gray-100 bg-gray-50/50">
                            {rows.map((r) => (
                                <div key={r.label} className="flex items-center justify-between gap-4 px-5 py-3.5">
                                    <dt className="text-sm font-bold text-gray-500">{r.label}</dt>
                                    <dd className={cn('text-sm font-black text-right break-all', r.ok ? 'text-gray-800' : 'text-red-600')}>{r.value}</dd>
                                </div>
                            ))}
                        </dl>
                        <p className="text-[11px] text-gray-400 mt-2 px-1 leading-relaxed">
                            학생은 {STUDENT_FILE_NAME}에서 고쳐요. 배치 기록은 {RECORDS_FILE_NAME}에 탭으로 쌓여요.
                        </p>
                    </div>

                    <div className="flex items-center gap-3 flex-wrap">
                        <button
                            type="button"
                            onClick={check}
                            disabled={checking}
                            className="px-5 py-3 bg-white text-indigo-700 border-2 border-indigo-200 hover:border-indigo-400 rounded-2xl font-black text-sm flex items-center gap-2 transition-all active:scale-95 disabled:opacity-50"
                        >
                            {checking ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
                            {checking ? '확인하는 중…' : '다시 확인'}
                        </button>
                        {!checking && (
                            <div
                                role={tone === 'ok' ? 'status' : 'alert'}
                                data-code={errorCode || undefined}
                                className={cn(
                                    'flex items-center gap-2 text-sm font-bold px-4 py-2.5 rounded-2xl border-2',
                                    tone === 'ok' && 'bg-emerald-50 border-emerald-200 text-emerald-700',
                                    tone === 'warn' && 'bg-amber-50 border-amber-200 text-amber-800',
                                    tone === 'bad' && 'bg-red-50 border-red-200 text-red-700'
                                )}
                            >
                                {tone === 'ok' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
                                {message}
                            </div>
                        )}
                    </div>

                    <div className="rounded-3xl border-2 border-red-100 bg-red-50/40 p-5">
                        <div className="flex items-start gap-3">
                            <ShieldAlert size={22} className="text-red-500 shrink-0 mt-0.5" />
                            <div className="flex-1">
                                <p className="text-sm font-black text-red-700">공용 컴퓨터를 썼다면</p>
                                <p className="text-xs text-red-600/80 mt-1 leading-relaxed font-medium">
                                    이 브라우저에 남은 배치 기록을 지워요. 엑셀 파일의 내용은 그대로예요.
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

                <div className="p-8 bg-gray-50 border-t flex justify-end">
                    <button type="button" onClick={onClose} className="px-10 py-3 bg-white text-gray-600 border border-gray-200 rounded-xl font-bold hover:bg-gray-100 transition-all">닫기</button>
                </div>
            </Motion.div>
        </Motion.div>
    );
}
