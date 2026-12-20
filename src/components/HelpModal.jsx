import React, { useEffect } from 'react';
import { motion as Motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { X } from 'lucide-react';
import { PLATFORM } from '@platform';

const IS_LOCAL = PLATFORM === 'local';

function Step({ n, title, children }) {
    return (
        <li className="grid grid-cols-[28px_1fr] gap-x-3 border-t border-[.5px] border-line py-5 first:border-t-0 first:pt-1">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[14px] font-extrabold leading-none text-accent">{n}</span>
            <div className="min-w-0">
                <h3 className="text-[17px] font-bold">{title}</h3>
                <div className="mt-2 space-y-2 text-[14px] leading-relaxed text-ink-2">{children}</div>
            </div>
        </li>
    );
}

function Note({ children }) {
    return <p className="rounded-[12px] bg-[var(--warn-soft)] px-3 py-2 text-[13px] text-warn">{children}</p>;
}

const B = ({ children }) => <strong className="font-semibold text-ink">{children}</strong>;

export function HelpModal({ isOpen, onClose }) {
    const reduceMotion = useReducedMotion();

    useEffect(() => {
        if (!isOpen) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [isOpen, onClose]);

    return (
        <AnimatePresence>
            {isOpen && (
                <Motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="modal-backdrop"
                    onClick={onClose}
                >
                    <Motion.div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="help-title"
                        initial={{ opacity: 0, y: reduceMotion ? 0 : 14, scale: reduceMotion ? 1 : 0.96, rotateX: reduceMotion ? 0 : 6 }}
                        animate={{ opacity: 1, y: 0, scale: 1, rotateX: 0 }}
                        exit={{ opacity: 0, y: reduceMotion ? 0 : 8, scale: reduceMotion ? 1 : 0.98 }}
                        transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 32 }}
                        className="modal max-w-[600px]"
                        onClick={(e) => e.stopPropagation()}
                    >
                        <div className="modal-head">
                            <div>
                                <h2 id="help-title" className="modal-title">사용법</h2>
                                <p className="modal-sub">
                                    {IS_LOCAL ? '엑셀 파일 하나로 자리를 배치해요.' : '통합 시트 하나로 자리를 배치해요.'}
                                </p>
                            </div>
                            <button type="button" onClick={onClose} aria-label="사용법 닫기" className="icon-btn">
                                <X size={16} strokeWidth={2} />
                            </button>
                        </div>

                        <div className="modal-body">
                            <ol>
                                {IS_LOCAL ? (
                                    <>
                                        <Step n="1" title="학생명렬.xlsx 채우기">
                                            <p>
                                                <B>자리배치_실행.bat</B>와 같은 폴더의 <B>학생명렬.xlsx</B>를 열어 학생을 입력하세요.
                                                B열 학번, C열 이름, D열 성별, E열 특이사항, F열 비고이고, 학번이 빈 줄은 건너뛰어요.
                                                규칙이 필요하면 <B>hidden</B> 탭에 적어요.
                                            </p>
                                        </Step>
                                        <Step n="2" title="고친 뒤 다시 불러오기">
                                            <p>엑셀에서 저장한 뒤 왼쪽 패널의 <B>시트 다시 불러오기</B>를 누르면 새로고침 없이 반영돼요.</p>
                                            <p>
                                                배치 결과는 <B>기록저장</B>을 누르면 <B>자리배치_기록.xlsx</B>에 새 탭으로 쌓이고, <B>불러오기</B>에서 다시 열 수 있어요.
                                                학생명렬.xlsx는 고치지 않아요.
                                            </p>
                                            <Note>자리배치_기록.xlsx가 엑셀에서 열려 있으면 저장되지 않아요. 닫고 다시 저장하세요.</Note>
                                            <p>프로그램 창(검은 창)을 닫으면 프로그램이 끝나요. 다시 쓰려면 자리배치_실행.bat를 실행하세요.</p>
                                        </Step>
                                    </>
                                ) : (
                                    <>
                                        <Step n="1" title="통합 시트 복사하기">
                                            <p>
                                                왼쪽 패널의 <B>통합 스프레드시트 복사</B> 버튼을 누르세요.
                                                학생 명렬, 배치 규칙, 결과 보관 탭이 하나로 합쳐진 전용 시트가 내 구글 드라이브에 복사돼요.
                                            </p>
                                        </Step>
                                        <Step n="2" title="내 시트와 연결하기">
                                            <p>한 번만 하면 돼요.</p>
                                            <ol className="list-decimal space-y-2 pl-5 marker:text-ink-3">
                                                <li>복사한 시트에서 <B>[확장 프로그램] → [Apps Script]</B>를 열고, 안내 문서의 <B>Code.js</B> 내용을 붙여 넣어 저장해요.</li>
                                                <li>시트를 새로고침한 뒤 메뉴 <B>ClassSeat → API 토큰 발급</B>을 눌러 토큰을 받아 적어 두세요.</li>
                                                <li><B>[배포] → [새 배포]</B>에서 유형을 <B>[웹 앱]</B>, 액세스를 <B>[모든 사용자]</B>로 정해 배포해요.</li>
                                                <li>이 화면 오른쪽 위 <B>설정</B>에 <B>웹앱 URL</B>과 <B>API 토큰</B>을 넣고 <B>연결 테스트</B>가 “연결 성공”이면 저장하세요.</li>
                                            </ol>
                                            <Note>권한 검토 창이 뜨면 계정 선택 → [고급] → [이동] → [허용] 순서로 진행하세요.</Note>
                                        </Step>
                                    </>
                                )}

                                <Step n="3" title="자리 배치하고 저장하기">
                                    <p>
                                        {IS_LOCAL ? '엑셀에 학생을 입력하고 다시 불러오면 반영돼요.' : '시트에 학생명을 넣으면 반영돼요.'}{' '}
                                        <B>새 자리 배치</B>를 누르면 조건에 맞춰 자리를 정하고, 자리를 끌어다 놓아 서로 바꿀 수도 있어요.
                                        <B> 이미지로 저장</B>을 누르면 결과가 PNG로 내려받아져요.
                                    </p>
                                    <p>
                                        특이사항에 '맨앞자리', '시력나쁨', '뒷줄 제외', '홍길동과 짝' 같은 말을 적으면 배치에 반영돼요.
                                        반영 결과는 <B>규칙 점검</B>에서 확인하세요. 학생 화면에는 띄우지 마세요.
                                    </p>
                                </Step>
                            </ol>

                            <div className="mt-2 border-t border-line pt-5">
                                <h3 className="text-[14px] font-semibold">공용 컴퓨터에서 썼다면</h3>
                                <p className="mt-1 text-[13px] leading-relaxed text-ink-2">
                                    {IS_LOCAL ? (
                                        <>설정 창의 <B>이 기기 데이터 모두 지우기</B>를 눌러 브라우저에 남은 배치 기록을 지워 주세요. 엑셀 파일의 내용은 그대로 남아요.</>
                                    ) : (
                                        <>설정 창 맨 아래의 <B>이 기기 데이터 모두 지우기</B>를 눌러 웹앱 주소, 토큰, 배치 기록을 지워 주세요. 시트에 저장된 내용은 그대로 남아요.</>
                                    )}
                                </p>
                            </div>
                        </div>

                        <div className="modal-foot">
                            <button type="button" onClick={onClose} className="btn btn-primary btn-md">확인</button>
                        </div>
                    </Motion.div>
                </Motion.div>
            )}
        </AnimatePresence>
    );
}
