import React from 'react';
import { motion as Motion, AnimatePresence } from 'framer-motion';
import { X, BookOpen, Copy, Settings, Wand2, FileSpreadsheet, FolderOpen, AlertTriangle, ShieldCheck, Trash2 } from 'lucide-react';
import { PLATFORM } from '@platform';

const IS_LOCAL = PLATFORM === 'local';

export function HelpModal({ isOpen, onClose }) {
    if (!isOpen) return null;

    return (
        <AnimatePresence>
            <Motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[200] bg-slate-900/60 backdrop-blur-md flex items-center justify-center p-8"
                onClick={onClose}
            >
                <Motion.div
                    initial={{ scale: 0.9, y: 20 }}
                    animate={{ scale: 1, y: 0 }}
                    exit={{ scale: 0.9, y: 20 }}
                    className="bg-white w-full max-w-3xl rounded-[2.5rem] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
                    onClick={e => e.stopPropagation()}
                >
                    {/* Header */}
                    <div className="p-8 bg-gradient-to-r from-indigo-600 via-purple-600 to-blue-600 text-white flex justify-between items-center">
                        <div>
                            <h2 className="text-3xl font-black flex items-center gap-3">
                                <BookOpen size={32} />
                                사용 설명서
                            </h2>
                            <p className="text-sm opacity-80 font-medium tracking-tight mt-2">
                                {IS_LOCAL ? '엑셀 파일 하나로 쓰는 스마트 자리 배치 가이드' : '단 하나의 통합 시트로 관리하는 스마트 자리 배치 가이드'}
                            </p>
                        </div>
                        <button
                            onClick={onClose}
                            className="p-3 hover:bg-white/20 rounded-full transition-colors"
                        >
                            <X size={24} />
                        </button>
                    </div>

                    {/* Content */}
                    <div className="flex-1 overflow-y-auto p-8 font-sans scrollbar-hide">
                        <div className="space-y-8">
                            {IS_LOCAL ? (
                                <>
                            {/* Step 1 (로컬판) */}
                            <section className="bg-gradient-to-br from-emerald-50 to-teal-50 p-6 rounded-3xl border-2 border-emerald-100/50">
                                <div className="flex items-start gap-5">
                                    <div className="w-12 h-12 bg-emerald-600 text-white rounded-2xl flex items-center justify-center font-black text-xl shrink-0 shadow-lg">
                                        1
                                    </div>
                                    <div className="flex-1">
                                        <h3 className="text-xl font-black text-gray-800 mb-3 flex items-center gap-2">
                                            <FileSpreadsheet size={20} className="text-emerald-600" />
                                            학생명렬.xlsx 채우기
                                        </h3>
                                        <p className="text-sm text-gray-700 leading-relaxed">
                                            <strong className="text-emerald-700">자리배치_실행.bat</strong>와 같은 폴더의 <strong className="text-emerald-700">학생명렬.xlsx</strong>를 열어 학생을 입력하세요.
                                            B열 학번, C열 이름, D열 성별, E열 특이사항, F열 비고이고, 학번이 빈 줄은 건너뛰어요.
                                            규칙이 필요하면 <strong>hidden</strong> 탭에 적어요.
                                        </p>
                                    </div>
                                </div>
                            </section>

                            {/* Step 2 (로컬판) */}
                            <section className="bg-gradient-to-br from-teal-50 to-cyan-50 p-6 rounded-3xl border-2 border-teal-100/50">
                                <div className="flex items-start gap-5">
                                    <div className="w-12 h-12 bg-teal-600 text-white rounded-2xl flex items-center justify-center font-black text-xl shrink-0 shadow-lg">
                                        2
                                    </div>
                                    <div className="flex-1">
                                        <h3 className="text-xl font-black text-gray-800 mb-3 flex items-center gap-2">
                                            <FolderOpen size={20} className="text-teal-600" />
                                            고친 뒤 다시 불러오기
                                        </h3>
                                        <div className="bg-white/80 p-5 rounded-2xl border border-teal-100 space-y-2 text-[12px] text-gray-600 leading-relaxed">
                                            <p>엑셀에서 저장한 뒤 왼쪽 패널의 <strong>시트 다시 불러오기</strong>를 누르면 새로고침 없이 반영돼요.</p>
                                            <p>배치 결과는 <strong>기록저장</strong>을 누르면 <strong>자리배치_기록.xlsx</strong>에 새 탭으로 쌓이고, <strong>불러오기</strong>에서 다시 열 수 있어요. 학생명렬.xlsx는 고치지 않아요.</p>
                                            <div className="flex gap-2 bg-amber-50 p-2 rounded-lg border border-amber-100 text-amber-800">
                                                <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                                                <span>자리배치_기록.xlsx가 엑셀에서 열려 있으면 저장되지 않아요. 닫고 다시 저장하세요.</span>
                                            </div>
                                            <p>프로그램 창(검은 창)을 닫으면 프로그램이 끝나요. 다시 쓰려면 자리배치_실행.bat를 실행하세요.</p>
                                        </div>
                                    </div>
                                </div>
                            </section>

                                </>
                            ) : (
                                <>
                            {/* Step 1 */}
                            <section className="bg-gradient-to-br from-indigo-50 to-blue-50 p-6 rounded-3xl border-2 border-indigo-100/50">
                                <div className="flex items-start gap-5">
                                    <div className="w-12 h-12 bg-indigo-600 text-white rounded-2xl flex items-center justify-center font-black text-xl shrink-0 shadow-lg">
                                        1
                                    </div>
                                    <div className="flex-1">
                                        <h3 className="text-xl font-black text-gray-800 mb-3 flex items-center gap-2">
                                            <Copy size={20} className="text-indigo-600" />
                                            통합 시트 파일 복사하기
                                        </h3>
                                        <p className="text-sm text-gray-700 mb-4 leading-relaxed">
                                            메인 페이지 좌측 패널의 <strong className="text-indigo-600">"통합 스프레드시트 복사"</strong> 버튼을 클릭하세요.
                                            학생 명렬, 배치 규칙, 결과 보관 탭이 하나로 합쳐진 전용 시트가 내 구글 드라이브에 복사돼요.
                                        </p>
                                    </div>
                                </div>
                            </section>

                            {/* Step 2 */}
                            <section className="bg-gradient-to-br from-purple-50 to-indigo-50 p-6 rounded-3xl border-2 border-purple-100/50">
                                <div className="flex items-start gap-5">
                                    <div className="w-12 h-12 bg-purple-600 text-white rounded-2xl flex items-center justify-center font-black text-xl shrink-0 shadow-lg">
                                        2
                                    </div>
                                    <div className="flex-1">
                                        <h3 className="text-xl font-black text-gray-800 mb-3 flex items-center gap-2">
                                            <Settings size={20} className="text-purple-600" />
                                            내 시트와 연결하기
                                        </h3>
                                        <div className="space-y-4">
                                            <div className="bg-white/80 p-5 rounded-2xl border border-purple-100 space-y-3">
                                                <div className="flex items-center gap-2 text-xs font-black text-purple-700">
                                                    <ShieldCheck size={16} /> 한 번만 하면 돼요
                                                </div>
                                                <div className="grid grid-cols-1 gap-2 text-[12px] text-gray-600 leading-relaxed">
                                                    <div className="flex gap-2">
                                                        <span className="font-bold text-purple-600 shrink-0">①</span>
                                                        <span>복사한 시트에서 <strong>[확장 프로그램] → [Apps Script]</strong>를 열고, 안내 문서의 <strong>Code.js</strong> 내용을 붙여 넣어 저장해요.</span>
                                                    </div>
                                                    <div className="flex gap-2">
                                                        <span className="font-bold text-purple-600 shrink-0">②</span>
                                                        <span>시트를 새로고침한 뒤 메뉴 <strong>ClassSeat → API 토큰 발급</strong>을 눌러 토큰을 받아 적어 두세요.</span>
                                                    </div>
                                                    <div className="flex gap-2">
                                                        <span className="font-bold text-purple-600 shrink-0">③</span>
                                                        <span><strong>[배포] → [새 배포]</strong>에서 유형을 <strong>[웹 앱]</strong>, 액세스를 <strong>[모든 사용자]</strong>로 정해 배포해요.</span>
                                                    </div>
                                                    <div className="flex gap-2 bg-amber-50 p-2 rounded-lg border border-amber-100 text-amber-800">
                                                        <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                                                        <span>권한 검토 창이 뜨면 계정 선택 → <strong>[고급]</strong> → <strong>[이동]</strong> → <strong>[허용]</strong> 순서로 진행하세요.</span>
                                                    </div>
                                                    <div className="flex gap-2">
                                                        <span className="font-bold text-purple-600 shrink-0">④</span>
                                                        <span>이 화면 오른쪽 위 <strong>설정</strong>에 <strong>웹앱 URL</strong>과 <strong>API 토큰</strong>을 넣고 <strong>연결 테스트</strong>가 "연결 성공"이면 저장하세요.</span>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </section>

                                </>
                            )}

                            {/* Step 3 */}
                            <section className="bg-gradient-to-br from-blue-50 to-cyan-50 p-6 rounded-3xl border-2 border-blue-100/50">
                                <div className="flex items-start gap-5">
                                    <div className="w-12 h-12 bg-blue-600 text-white rounded-2xl flex items-center justify-center font-black text-xl shrink-0 shadow-lg">
                                        3
                                    </div>
                                    <div className="flex-1">
                                        <h3 className="text-xl font-black text-gray-800 mb-3 flex items-center gap-2">
                                            <Wand2 size={20} className="text-blue-600" />
                                            스마트한 자리 배치 및 활용
                                        </h3>
                                        <div className="space-y-3">
                                            <p className="text-sm text-gray-700 leading-relaxed">
                                                {IS_LOCAL ? '엑셀에 학생을 입력하고 다시 불러오면 반영됩니다.' : '시트에 학생명을 넣으면 즉시 반영됩니다.'} 이미지 저장 버튼을 누르면 <strong>내 컴퓨터로 결과가 바로 다운로드</strong>됩니다.
                                            </p>
                                            <div className="grid grid-cols-2 gap-3">
                                                <div className="p-4 bg-white rounded-2xl border border-blue-100">
                                                    <p className="text-[11px] font-black text-blue-600 mb-1">💡 팁: 특이사항 반영</p>
                                                    <p className="text-[10px] text-gray-400 font-medium leading-relaxed italic">'맨앞자리', '시력나쁨', '뒷줄 제외', '홍길동과 짝' 같은 말을 특이사항에 적어 보세요.</p>
                                                </div>
                                                <div className="p-4 bg-white rounded-2xl border border-blue-100">
                                                    <p className="text-[11px] font-black text-blue-600 mb-1">📸 이미지 저장</p>
                                                    <p className="text-[10px] text-gray-400 font-medium leading-relaxed italic">학급 SNS 공유나 출력을 위해 로컬 컴퓨터에 PNG로 즉시 저장됩니다.</p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </section>

                            {/* 공용 PC 팁 */}
                            <section className="bg-red-50/60 p-5 rounded-3xl border-2 border-red-100">
                                <div className="flex items-start gap-4">
                                    <Trash2 size={22} className="text-red-500 shrink-0 mt-0.5" />
                                    <div>
                                        <p className="text-sm font-black text-red-700 mb-1">공용 컴퓨터에서 썼다면</p>
                                        <p className="text-xs text-red-700/80 leading-relaxed font-medium">
                                            {IS_LOCAL ? (
                                                <>설정 창의 <strong>이 기기 데이터 모두 지우기</strong>를 눌러 브라우저에 남은 배치 기록을 지워 주세요. 엑셀 파일의 내용은 그대로 남아요.</>
                                            ) : (
                                                <>설정 창 맨 아래의 <strong>이 기기 데이터 모두 지우기</strong>를 눌러 웹앱 주소, 토큰, 배치 기록을 지워 주세요. 시트에 저장된 내용은 그대로 남아요.</>
                                            )}
                                        </p>
                                    </div>
                                </div>
                            </section>
                        </div>
                    </div>

                    {/* Footer */}
                    <div className="p-8 bg-gray-50 border-t flex justify-end">
                        <button
                            onClick={onClose}
                            className="px-10 py-3.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:shadow-lg hover:shadow-indigo-100 text-white rounded-2xl font-black transition-all active:scale-95"
                        >
                            가이드를 확인했습니다
                        </button>
                    </div>
                </Motion.div>
            </Motion.div>
        </AnimatePresence>
    );
}
