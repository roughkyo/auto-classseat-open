import React, { useState, useEffect, useCallback } from 'react';
import { motion as Motion, useReducedMotion } from 'framer-motion';
import { X, Loader2 } from 'lucide-react';
import { api, ApiError, STUDENT_FILE_NAME, RECORDS_FILE_NAME } from './excelApi';
import { useStore } from '../../store';
import { toast } from '../../lib/toastStore';
import { cn } from '../../lib/utils';
import { ThemeToggle } from '../../components/ui/ThemeToggle';

// 부모가 열릴 때만 마운트한다: {show && <SettingsModal onClose onSaved />}
export function SettingsModal({ onClose, onSaved }) {
    const reduceMotion = useReducedMotion();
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

    // 서버가 응답했으면 status가 있다. 학생 파일이 읽혀야(pingInfo) '연결됨'.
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
            transition={{ duration: 0.15 }}
            className="modal-backdrop"
            onClick={onClose}
        >
            <Motion.div
                role="dialog"
                aria-modal="true"
                aria-labelledby="local-settings-title"
                initial={{ opacity: 0, y: reduceMotion ? 0 : 14, scale: reduceMotion ? 1 : 0.96, rotateX: reduceMotion ? 0 : 6 }}
                animate={{ opacity: 1, y: 0, scale: 1, rotateX: 0 }}
                transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 32 }}
                className="modal"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="modal-head">
                    <div>
                        <h2 id="local-settings-title" className="modal-title">설정</h2>
                        <p className="modal-sub">이 컴퓨터의 엑셀 파일을 쓰는 로컬판이에요. 따로 입력할 설정은 없어요.</p>
                    </div>
                    <button type="button" onClick={onClose} aria-label="설정 닫기" className="icon-btn">
                        <X size={16} strokeWidth={2} />
                    </button>
                </div>

                <div className="modal-body space-y-5">
                    <div>
                        <h3 className="field-label">파일 정보</h3>
                        <dl className="divide-y divide-line overflow-hidden rounded-[16px] bg-[var(--surface)] shadow-card">
                            {rows.map((r) => (
                                <div key={r.label} className="flex items-center justify-between gap-4 px-4 py-3">
                                    <dt className="text-[13px] text-ink-2">{r.label}</dt>
                                    <dd className={cn('break-all text-right text-[13px] font-medium', r.ok ? 'text-ink' : 'text-danger')}>{r.value}</dd>
                                </div>
                            ))}
                        </dl>
                        <p className="field-hint">
                            학생은 {STUDENT_FILE_NAME}에서 고쳐요. 배치 기록은 {RECORDS_FILE_NAME}에 탭으로 쌓여요.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <button type="button" onClick={check} disabled={checking} className="btn btn-md">
                            {checking && <Loader2 size={14} className="animate-spin" />}
                            {checking ? '확인하는 중…' : '다시 확인'}
                        </button>
                        {!checking && (
                            <p
                                role={tone === 'ok' ? 'status' : 'alert'}
                                data-code={errorCode || undefined}
                                className={cn(
                                    'text-[13px] font-medium',
                                    tone === 'ok' && 'text-ok',
                                    tone === 'warn' && 'text-warn',
                                    tone === 'bad' && 'text-danger'
                                )}
                            >
                                {message}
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
                            이 브라우저에 남은 배치 기록을 지워요. 엑셀 파일의 내용은 그대로예요.
                        </p>
                        <button type="button" onClick={handleClearData} className="btn btn-danger mt-3">
                            이 기기 데이터 모두 지우기
                        </button>
                    </div>
                </div>

                <div className="modal-foot">
                    <button type="button" onClick={onClose} className="btn btn-md">닫기</button>
                </div>
            </Motion.div>
        </Motion.div>
    );
}
