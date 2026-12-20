import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, rectSortingStrategy } from '@dnd-kit/sortable';
import { Link } from 'react-router-dom';
import {
    Wand2, Monitor, LayoutGrid, Users,
    Settings, CircleHelp, Sparkles, Database, Lock, RotateCcw,
    Layers, History, RefreshCw, Scissors, CloudUpload, CloudDownload, Image as ImageIcon,
    Loader2, X, ChevronRight, CheckCircle2, Copy, ExternalLink, BookOpen, Volume2, VolumeX,
    KeyRound, AlertTriangle, ArrowUpToLine, ArrowDownToLine, Ban
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { motion as Motion, useAnimation, AnimatePresence } from 'framer-motion';
import html2canvas from 'html2canvas';

import { SeatCard } from '../components/seat/SeatCard';
import { HelpModal } from '../components/HelpModal';
import { SettingsModal } from '../components/SettingsModal';
import { api, ApiError } from '../services/api';
import { buildRules, summarizeNoteRules } from '../lib/noteParser';
import { toast } from '../lib/toastStore';
import { useSeatLogic } from '../hooks/useSeatLogic';
import { useStore } from '../store';
import { cn } from '../lib/utils';

const SOUND_URLS = {
    firework: 'https://actions.google.com/sounds/v1/science_fiction/firework_rocket_launch.ogg',
    pop: 'https://actions.google.com/sounds/v1/cartoon/pop.ogg',
    success: 'https://actions.google.com/sounds/v1/human_voices/applause_moderate.ogg',
};

const errorMessage = (e, fallback) => (e instanceof ApiError ? e.message : fallback);

export default function MainPage() {
    const [students, setStudents] = useState([]);
    // 시트 hidden 규칙은 배치 계산에만 쓰고 화면에는 절대 표시하지 않는다(프로젝터 노출 방지).
    const [hiddenRules, setHiddenRules] = useState(null);
    const [dataLoading, setDataLoading] = useState(true);
    const [loadError, setLoadError] = useState(null);
    const [loading, setLoading] = useState(false); // 배치·불러오기 진행 중
    const [actionLoading, setActionLoading] = useState(null); // 'image', 'sheet', 'load'
    const [showHistory, setShowHistory] = useState(false);
    const [historyList, setHistoryList] = useState([]);
    const [showHelpModal, setShowHelpModal] = useState(false);
    const [showSettingsModal, setShowSettingsModal] = useState(false);
    const [countdown, setCountdown] = useState(null);

    const canvasRef = useRef(null);
    const mainControls = useAnimation();
    const soundsRef = useRef(null);
    const audioCtxRef = useRef(null);

    const {
        seats, studentCount, assignments, setAssignments, commitArrangement, fixedSeats, toggleFixedSeat,
        seatDesignations, toggleDesignation, selectedSeatId, setSelectedSeatId, resetLayout,
        options, setOptions, uncoveredSeats, revealSeat, resetUncovered
    } = useStore();

    const { solveArrangement } = useSeatLogic();
    const configured = api.isConfigured();

    // --- 사운드: 처음 재생할 때 만들고 계속 재사용 ---
    const playBeep = () => {
        try {
            if (!audioCtxRef.current) {
                const Ctx = window.AudioContext || window.webkitAudioContext;
                if (!Ctx) return;
                audioCtxRef.current = new Ctx();
            }
            const context = audioCtxRef.current;
            if (context.state === 'suspended') context.resume();
            const oscillator = context.createOscillator();
            const gainNode = context.createGain();
            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(880, context.currentTime);
            gainNode.gain.setValueAtTime(0.1, context.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.01, context.currentTime + 0.1);
            oscillator.connect(gainNode);
            gainNode.connect(context.destination);
            oscillator.start();
            oscillator.stop(context.currentTime + 0.1);
        } catch (e) {
            console.error('Beep failed', e);
        }
    };

    const playSound = (type) => {
        // 기존 저장 데이터에 isSoundEnabled가 없으면(undefined) 켜진 것으로 본다
        if (useStore.getState().options?.isSoundEnabled === false) return;
        if (type === 'beep') {
            playBeep();
            return;
        }
        if (!soundsRef.current) {
            soundsRef.current = {};
        }
        if (!soundsRef.current[type]) {
            soundsRef.current[type] = new Audio(SOUND_URLS[type]);
        }
        const sound = soundsRef.current[type];
        sound.currentTime = 0;
        sound.play().catch((e) => console.error('Sound play failed:', e));
    };

    // --- 데이터 불러오기(처음, 설정 저장 뒤, 다시 시도에서 공용) ---
    const loadData = useCallback(async () => {
        if (!api.isConfigured()) {
            setStudents([]);
            setHiddenRules(null);
            setLoadError(null);
            setDataLoading(false);
            return;
        }
        setDataLoading(true);
        setLoadError(null);
        try {
            const data = await api.getAllData();
            const list = data.students || [];
            setStudents(list);
            setHiddenRules(data.hiddenRules || null);
            const st = useStore.getState();
            st.setStudentCount(list.length);
            st.syncStudents(list);
            if (list.length > 0 && st.seats.length === 0) st.resetLayout(list.length);
            return { ok: true, count: list.length };
        } catch (e) {
            console.error('Init Error', e);
            const message = errorMessage(e, '시트 데이터를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.');
            setLoadError(message);
            return { ok: false, message };
        } finally {
            setDataLoading(false);
        }
    }, []);

    // 시트를 고친 뒤 새로고침 없이 최신 명단·hidden 규칙을 다시 읽는다.
    const handleReloadSheet = useCallback(async () => {
        if (!api.isConfigured()) {
            setShowSettingsModal(true);
            return;
        }
        const result = await loadData();
        if (result?.ok) toast.success(`시트를 다시 불러왔어요 · 학생 ${result.count}명`);
        else if (result) toast.error(result.message);
    }, [loadData]);

    useEffect(() => {
        loadData();
    }, [loadData]);

    // 배치가 비어 있으면 번호순으로 처음 배치(자동 배치가 아니므로 commit이 아닌 setAssignments)
    useEffect(() => {
        if (dataLoading || students.length === 0 || seats.length === 0) return;
        if (Object.keys(assignments).length > 0) return;
        const initialMap = {};
        const sorted = [...students].sort((a, b) => (parseInt(a.id, 10) || 0) - (parseInt(b.id, 10) || 0));
        seats.forEach((seat, idx) => {
            if (sorted[idx]) initialMap[seat.id] = sorted[idx];
        });
        setAssignments(initialMap);
    }, [students, seats, assignments, dataLoading, setAssignments]);

    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

    const handleDragEnd = (event) => {
        const { active, over } = event;
        if (over && active.id !== over.id) {
            const newMap = { ...assignments };
            const source = assignments[active.id];
            const target = assignments[over.id];
            if (target) newMap[active.id] = target; else delete newMap[active.id];
            if (source) newMap[over.id] = source; else delete newMap[over.id];
            setAssignments(newMap);
        }
    };

    const handleShuffle = async () => {
        if (loading) return;
        if (students.length === 0) {
            toast.info('학생 명단이 비어 있어요. 설정에서 시트를 연결해 주세요.');
            return;
        }
        if (seats.length === 0) {
            toast.info('좌석이 없어요. 레이아웃에서 좌석을 만들어 주세요.');
            return;
        }
        try {
            setLoading(true);
            resetUncovered();

            // 1. 카운트다운
            for (let i = 3; i > 0; i--) {
                setCountdown(i);
                playSound('beep');
                await new Promise((r) => setTimeout(r, 800));
            }
            setCountdown(null);
            playSound('success');

            // 2. 화면 흔들림
            mainControls.start({
                x: [-20, 20, -20, 20, -10, 10, -5, 5, 0],
                rotate: [-2, 2, -2, 2, -1, 1, 0],
                transition: { duration: 0.6, ease: 'easeInOut' }
            });

            // 카운트다운 중 바뀐 값을 반영하려고 최신 상태를 읽는다
            const st = useStore.getState();
            const fixedAssignments = {};
            Object.keys(st.fixedSeats).forEach((sid) => {
                if (st.fixedSeats[sid] && st.assignments[sid]) fixedAssignments[sid] = st.assignments[sid];
            });

            const result = solveArrangement({
                students,
                seats: st.seats,
                fixedAssignments,
                rules: buildRules(students, hiddenRules),
                designations: st.seatDesignations,
                lastAssignments: st.lastAssignments,
                options: st.options
            });
            commitArrangement(result.assignments);

            if (result.unplaced?.length > 0) {
                toast.warning(`${result.unplaced.length}명이 좌석 부족으로 배치되지 않았어요`);
            }
            if (result.unmet?.length > 0) {
                toast.info(`조건 ${result.unmet.length}개는 최선을 다했지만 지키지 못했어요`);
            }

            // 3. 폭죽
            const count = 200;
            const defaults = { origin: { y: 0.7 }, zIndex: 1000 };
            const fire = (particleRatio, opts) => {
                confetti({ ...defaults, ...opts, particleCount: Math.floor(count * particleRatio) });
            };
            fire(0.25, { spread: 26, startVelocity: 55 });
            fire(0.2, { spread: 60 });
            fire(0.35, { spread: 100, decay: 0.91, scalar: 0.8 });
            fire(0.1, { spread: 120, startVelocity: 25, decay: 0.92, scalar: 1.2 });
            fire(0.1, { spread: 120, startVelocity: 45 });

            setTimeout(() => {
                confetti({ ...defaults, particleCount: 150, angle: 60, spread: 55, origin: { x: 0 } });
                confetti({ ...defaults, particleCount: 150, angle: 120, spread: 55, origin: { x: 1 } });
                playSound('firework');
            }, 200);

            setTimeout(() => {
                confetti({
                    ...defaults,
                    particleCount: 50,
                    scalar: 2,
                    shapes: ['circle'],
                    colors: ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#ff00ff'],
                    origin: { y: 0.5 }
                });
                playSound('pop');
            }, 500);
        } catch (err) {
            console.error(err);
            toast.error('배치 중 오류가 발생했어요. 다시 시도해 주세요.');
        } finally {
            setCountdown(null);
            setLoading(false);
        }
    };

    const handleSaveAsImage = async () => {
        if (!canvasRef.current) return;
        try {
            setActionLoading('image');
            const canvas = await html2canvas(canvasRef.current, {
                backgroundColor: '#ffffff',
                scale: 2,
                useCORS: true,
                logging: false
            });
            const imageData = canvas.toDataURL('image/png');
            const now = new Date();
            const dateStr = `${now.getMonth() + 1}${now.getDate()}_${now.getHours()}${now.getMinutes()}`;
            const fileName = `자리배치_${dateStr}.png`;

            const link = document.createElement('a');
            link.style.display = 'none';
            link.href = imageData;
            link.download = fileName;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);

            toast.success(`'${fileName}' 파일로 저장했어요`);
        } catch (e) {
            console.error('Image Export Error', e);
            toast.error('이미지를 만들지 못했어요. 다시 시도해 주세요.');
        } finally {
            setActionLoading(null);
        }
    };

    const handleSaveToSheet = async () => {
        if (Object.keys(assignments).length === 0) {
            toast.info('저장할 배치가 없어요. 먼저 자리를 배치해 주세요.');
            return;
        }
        try {
            setActionLoading('sheet');
            const { sheetName } = await api.saveToSheet(assignments, fixedSeats);
            toast.success(sheetName ? `'${sheetName}' 시트에 저장했어요` : '시트에 저장했어요');
        } catch (e) {
            console.error(e);
            toast.error(errorMessage(e, '시트에 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.'));
        } finally {
            setActionLoading(null);
        }
    };

    const handleOpenHistory = async () => {
        try {
            setActionLoading('load');
            const list = await api.listHistory();
            setHistoryList(list || []);
            setShowHistory(true);
        } catch (e) {
            console.error(e);
            toast.error(errorMessage(e, '저장된 기록을 불러오지 못했어요.'));
        } finally {
            setActionLoading(null);
        }
    };

    const handleLoadHistoryItem = async (sheetName) => {
        try {
            setLoading(true);
            const data = await api.loadHistory(sheetName);
            const byId = new Map(students.map((s) => [String(s.id), s]));
            const byName = new Map(students.map((s) => [s.name, s]));
            const seatIds = new Set(seats.map((s) => s.id));
            const newAssignments = {};
            let missed = 0;
            (data || []).forEach((item) => {
                const key = String(item.studentId ?? '').trim();
                const master = (key && byId.get(key)) || byName.get(item.studentName);
                if (master && seatIds.has(item.seatId)) newAssignments[item.seatId] = master;
                else missed += 1;
            });
            setAssignments(newAssignments);
            setShowHistory(false);
            toast.success(`'${sheetName}' 배치를 불러왔어요`);
            if (missed > 0) toast.warning(`${missed}명은 현재 명단이나 좌석과 맞지 않아 건너뛰었어요`);
        } catch (e) {
            console.error(e);
            toast.error(errorMessage(e, '배치를 불러오지 못했어요.'));
        } finally {
            setLoading(false);
        }
    };

    // 특이사항(학생 명렬의 details)만 요약한다. hidden 시트 규칙은 넣지 않는다.
    const noteSummary = useMemo(() => summarizeNoteRules(students), [students]);
    const noteGroups = [
        { key: 'first', label: '맨앞', icon: ArrowUpToLine, tone: 'red' },
        { key: 'front', label: '앞자리', icon: RefreshCw, tone: 'blue' },
        { key: 'preferBack', label: '뒷자리 선호', icon: ArrowDownToLine, tone: 'emerald' },
        { key: 'noBack', label: '뒷줄 제외', icon: Ban, tone: 'amber' },
        { key: 'pairs', label: '희망짝', icon: Scissors, tone: 'pink' },
    ];
    const TONES = {
        red: ['text-red-600', 'border-red-100'],
        blue: ['text-blue-500', 'border-blue-100'],
        emerald: ['text-emerald-600', 'border-emerald-100'],
        amber: ['text-amber-600', 'border-amber-100'],
        pink: ['text-pink-500', 'border-pink-100'],
    };
    const hasNotes = noteGroups.some((g) => (noteSummary[g.key] || []).length > 0);

    const stats = useMemo(() => ({
        total: students.length,
        male: students.filter((s) => s.gender === '남').length,
        female: students.filter((s) => s.gender === '여').length,
        fixed: Object.values(fixedSeats).filter(Boolean).length
    }), [students, fixedSeats]);

    const selectedStudent = assignments[selectedSeatId];
    const seatMismatch = !dataLoading && !loadError && students.length > 0 && seats.length !== students.length;

    const handleCopySheet = (url) => {
        window.open(url, '_blank', 'noopener,noreferrer');
    };

    return (
        <div className="h-screen flex flex-col bg-gray-50 overflow-hidden font-sans select-none">
            <HelpModal isOpen={showHelpModal} onClose={() => setShowHelpModal(false)} />
            {showSettingsModal && <SettingsModal onClose={() => setShowSettingsModal(false)} onSaved={loadData} />}

            <header className="h-14 bg-white border-b flex items-center justify-between px-6 shrink-0 shadow-sm z-30">
                <div className="flex items-center gap-2">
                    <Monitor className="text-primary w-5 h-5" />
                    <h1 className="font-bold text-lg bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">
                        ClassSeat Manager
                    </h1>
                </div>
                <div className="flex items-center gap-3 text-gray-500 text-sm">
                    <button
                        onClick={() => setShowHelpModal(true)}
                        className="flex items-center gap-1 hover:text-blue-600 hover:bg-blue-50 px-3 py-2 rounded-lg transition-all font-bold"
                    >
                        <BookOpen size={16} /> 사용법
                    </button>
                    <button
                        onClick={() => setShowSettingsModal(true)}
                        className="flex items-center gap-1 hover:text-indigo-600 hover:bg-indigo-50 px-3 py-2 rounded-lg transition-all font-bold"
                    >
                        <Settings size={16} /> 설정
                    </button>
                </div>
            </header>

            {/* 상태 배너: 설정 전 / 불러오기 오류 / 좌석 수 불일치 */}
            {!configured && (
                <div role="status" className="shrink-0 px-6 py-3 bg-gradient-to-r from-indigo-600 to-blue-600 text-white flex items-center justify-between gap-4 z-20">
                    <div className="flex items-center gap-3 text-sm font-bold">
                        <KeyRound size={18} /> 시작하려면 설정에서 웹앱 주소와 토큰을 입력하세요
                    </div>
                    <button type="button" onClick={() => setShowSettingsModal(true)} className="px-4 py-1.5 bg-white text-indigo-700 rounded-xl font-black text-xs hover:bg-indigo-50 transition-all active:scale-95 flex items-center gap-1.5">
                        <Settings size={14} /> 설정 열기
                    </button>
                </div>
            )}
            {configured && loadError && (
                <div role="alert" className="shrink-0 px-6 py-3 bg-red-50 border-b-2 border-red-200 text-red-800 flex items-center justify-between gap-4 z-20">
                    <div className="flex items-center gap-3 text-sm font-bold">
                        <AlertTriangle size={18} className="shrink-0" /> {loadError}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <button type="button" onClick={loadData} disabled={dataLoading} className="px-4 py-1.5 bg-red-600 text-white rounded-xl font-black text-xs hover:bg-red-700 transition-all active:scale-95 flex items-center gap-1.5 disabled:opacity-50">
                            <RefreshCw size={14} className={dataLoading ? 'animate-spin' : ''} /> 다시 시도
                        </button>
                        <button type="button" onClick={() => setShowSettingsModal(true)} className="px-4 py-1.5 bg-white text-red-700 border border-red-200 rounded-xl font-black text-xs hover:bg-red-100 transition-all active:scale-95 flex items-center gap-1.5">
                            <Settings size={14} /> 설정
                        </button>
                    </div>
                </div>
            )}
            {seatMismatch && (
                <div role="status" className="shrink-0 px-6 py-3 bg-amber-50 border-b-2 border-amber-200 text-amber-900 flex items-center justify-between gap-4 z-20">
                    <div className="flex items-center gap-3 text-sm font-bold">
                        <AlertTriangle size={18} className="shrink-0" /> 학생 {students.length}명 / 좌석 {seats.length}석
                    </div>
                    <button type="button" onClick={() => { resetLayout(students.length); toast.success(`좌석을 ${students.length}석으로 다시 만들었어요`); }} className="px-4 py-1.5 bg-amber-500 text-white rounded-xl font-black text-xs hover:bg-amber-600 transition-all active:scale-95 shrink-0">
                        학생 수에 맞게 좌석 다시 만들기
                    </button>
                </div>
            )}

            <div className="flex flex-1 overflow-hidden">
                <aside className="w-72 bg-white border-r flex flex-col p-4 gap-6 shrink-0 shadow-inner z-20 overflow-y-auto">
                    {/* 스프레드시트 복사 섹션 */}
                    <section className="bg-gradient-to-br from-indigo-50 to-blue-50 p-5 rounded-[2rem] border-2 border-indigo-100/50 shadow-sm">
                        <h3 className="text-[10px] font-black text-indigo-400 uppercase mb-4 flex items-center gap-2 tracking-[0.2em] px-1">
                            <Copy size={12} /> Spreadsheet Setup
                        </h3>
                        <div className="space-y-3">
                            <p className="text-[11px] text-gray-500 font-bold px-1 leading-relaxed">
                                아래 버튼을 눌러 통합 시트를 본인 계정으로 복사하세요.
                            </p>
                            <button
                                onClick={() => handleCopySheet('https://docs.google.com/spreadsheets/d/1-IuFlQmj298CtcRwG8sQZnkTR0pes6bePU_OFdCuuY8/copy')}
                                className="w-full py-3.5 bg-white hover:bg-slate-50 text-indigo-700 border-2 border-indigo-200 rounded-2xl font-black text-xs flex items-center justify-center gap-2 transition-all shadow-sm active:scale-95 group"
                            >
                                <ExternalLink size={16} className="text-indigo-500 group-hover:rotate-12 transition-transform" />
                                통합 스프레드시트 복사
                            </button>
                            <div className="flex items-center gap-2 px-1 text-[9px] text-indigo-400 font-bold">
                                <CheckCircle2 size={10} /> 학생명렬 + hidden + 결과보관
                            </div>
                        </div>
                    </section>

                    <section>
                        <h3 className="text-xs font-bold text-gray-400 uppercase mb-3 flex items-center gap-2 tracking-widest">
                            <Sparkles size={14} className="text-indigo-500" /> 메인 메뉴
                        </h3>
                        <div className="space-y-2">
                            <button
                                onClick={handleShuffle}
                                disabled={loading || dataLoading}
                                className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl font-bold flex items-center justify-center gap-3 shadow-lg shadow-blue-100 transition-all active:scale-[0.98] disabled:opacity-50"
                            >
                                <Wand2 size={20} className={loading ? "animate-spin" : ""} /> {loading ? "배치 중..." : "새 자리 배치"}
                            </button>
                            <div className="grid grid-cols-2 gap-2">
                                <Link to="/layout" className="flex-1 py-2 bg-gray-50 hover:bg-gray-100 text-gray-700 border border-gray-200 rounded-lg font-bold text-xs flex items-center justify-center gap-2 transition-colors">
                                    <LayoutGrid size={14} /> 레이아웃
                                </Link>
                                <button
                                    onClick={() => { if (window.confirm('배치와 고정·지정 설정을 모두 초기화할까요?')) resetLayout(students.length || studentCount); }}
                                    className="flex-1 py-2 bg-gray-50 hover:bg-gray-100 text-gray-400 rounded-lg font-bold text-xs flex items-center justify-center gap-2 border border-transparent"
                                >
                                    <RotateCcw size={14} /> 초기화
                                </button>
                            </div>
                        </div>
                    </section>

                    {/* --- Save & Load Section --- */}
                    <section className="bg-indigo-50/50 p-3 rounded-2xl border border-indigo-100/50">
                        <h3 className="text-xs font-bold text-indigo-400 uppercase mb-3 flex items-center gap-2 tracking-widest">
                            <Database size={14} /> 데이터 관리
                        </h3>
                        <div className="grid grid-cols-1 gap-2">
                            <button
                                type="button"
                                onClick={handleReloadSheet}
                                disabled={dataLoading || !!actionLoading}
                                title="시트에서 학생 명렬과 hidden 규칙을 다시 읽어 와요"
                                className="w-full py-2 bg-white text-gray-700 border border-gray-200 rounded-lg font-bold text-xs flex items-center justify-center gap-2 hover:bg-gray-50 transition-all shadow-sm active:scale-95 disabled:opacity-50"
                            >
                                <RefreshCw size={14} className={cn("text-indigo-500", dataLoading && "animate-spin")} />
                                {dataLoading ? '불러오는 중…' : '시트 다시 불러오기'}
                            </button>
                            <button
                                onClick={handleSaveAsImage}
                                disabled={!!actionLoading}
                                className="w-full py-2 bg-white text-gray-700 border border-gray-200 rounded-lg font-bold text-xs flex items-center justify-center gap-2 hover:bg-gray-50 transition-all shadow-sm active:scale-95"
                            >
                                {actionLoading === 'image' ? <Loader2 size={14} className="animate-spin" /> : <ImageIcon size={14} className="text-blue-500" />}
                                이미지로 저장
                            </button>
                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    onClick={handleSaveToSheet}
                                    disabled={!!actionLoading}
                                    className="py-2 bg-white text-gray-700 border border-gray-200 rounded-lg font-bold text-xs flex items-center justify-center gap-2 hover:bg-gray-50 transition-all shadow-sm active:scale-95"
                                >
                                    {actionLoading === 'sheet' ? <Loader2 size={14} className="animate-spin" /> : <CloudUpload size={14} className="text-green-500" />}
                                    시트저장
                                </button>
                                <button
                                    onClick={handleOpenHistory}
                                    disabled={!!actionLoading}
                                    className="py-2 bg-white text-gray-700 border border-gray-200 rounded-lg font-bold text-xs flex items-center justify-center gap-2 hover:bg-gray-50 transition-all shadow-sm active:scale-95"
                                >
                                    {actionLoading === 'load' ? <Loader2 size={14} className="animate-spin" /> : <CloudDownload size={14} className="text-orange-500" />}
                                    불러오기
                                </button>
                            </div>
                        </div>
                    </section>

                    <section className="bg-gray-50/80 p-3 rounded-2xl border border-gray-100">
                        <h3 className="text-xs font-bold text-gray-400 uppercase mb-3 flex items-center gap-2">
                            <Layers size={14} className="text-orange-500" /> 구성 옵션
                        </h3>
                        <div className="space-y-3">
                            {[
                                { label: "덮개 효과", key: "isCoverEffect" },
                                { label: "이전 자리 안앉기", key: "avoidPrevSeat" },
                                { label: "이전 짝궁 안만나기", key: "avoidPrevPartner" },
                                { label: "자동 남녀 배치", key: "autoGenderMix" },
                                { label: "효과음 켜기", key: "isSoundEnabled" }
                            ].map(opt => (
                                <label key={opt.key} className="flex items-center justify-between cursor-pointer group hover:bg-white p-1 rounded-lg transition-colors">
                                    <div className="flex items-center gap-2">
                                        {opt.key === 'isSoundEnabled' && (options.isSoundEnabled !== false ? <Volume2 size={14} className="text-blue-500" /> : <VolumeX size={14} className="text-gray-400" />)}
                                        <span className="text-sm font-bold text-gray-600">{opt.label}</span>
                                    </div>
                                    <input type="checkbox" checked={options[opt.key] !== false} onChange={(e) => setOptions({ [opt.key]: e.target.checked })} className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 cursor-pointer" />
                                </label>
                            ))}
                        </div>
                    </section>

                    <section>
                        <h3 className="text-xs font-bold text-gray-400 uppercase mb-3 flex items-center gap-2">
                            <CircleHelp size={14} className="text-blue-500" /> 특이사항 (반영규칙)
                        </h3>
                        <div className="space-y-2 bg-blue-50/40 p-3 rounded-xl border border-blue-50 max-h-[200px] overflow-y-auto">
                            {!hasNotes && (
                                <p className="text-[11px] text-gray-400 font-bold leading-relaxed">
                                    학생 명렬의 특이사항에 '맨앞', '시력', '뒷줄 제외', '○○와 짝' 같은 말을 적으면 여기에 정리돼요.
                                </p>
                            )}
                            {noteGroups.map(({ key, label, icon, tone }) => {
                                const Icon = icon;
                                const items = noteSummary[key] || [];
                                if (items.length === 0) return null;
                                return (
                                    <div key={key} className="mb-2">
                                        <div className={cn('text-[10px] font-black mb-1 flex items-center gap-1', TONES[tone][0])}><Icon size={10} /> {label}</div>
                                        <div className="flex flex-wrap gap-1">
                                            {items.map((n) => (
                                                <span key={n} className={cn('px-1.5 py-0.5 bg-white border rounded text-[10px] font-bold', TONES[tone][0], TONES[tone][1])}>{n}</span>
                                            ))}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>

                    {selectedSeatId && (
                        <section className="mt-auto pt-4 border-t animate-in fade-in slide-in-from-bottom-5">
                            <div className="bg-gray-900 text-white rounded-[1.5rem] p-4 shadow-2xl">
                                <div className="text-[10px] font-black opacity-30 tracking-widest mb-1">{selectedSeatId}</div>
                                <div className="text-lg font-black mb-3">
                                    {selectedStudent ? <>{selectedStudent.name} <span className="text-xs opacity-50 font-medium">({selectedStudent.gender})</span></> : <span className="text-gray-500">빈 좌석</span>}
                                </div>
                                <div className="space-y-2">
                                    <button
                                        onClick={() => toggleFixedSeat(selectedSeatId)}
                                        className={cn("w-full py-2.5 rounded-xl flex items-center justify-center gap-2 font-black text-sm transition-all", fixedSeats[selectedSeatId] ? "bg-red-500 hover:bg-red-600 border-red-400" : "bg-white/10 hover:bg-white/20 text-white border border-white/10")}
                                    >
                                        <Lock size={16} /> {fixedSeats[selectedSeatId] ? '고정 해제' : '자리 고정'}
                                    </button>
                                    <div className="flex gap-2">
                                        <button onClick={() => toggleDesignation(selectedSeatId, '남')} className={cn("flex-1 text-[10px] py-2 rounded-lg font-bold border transition-all", seatDesignations[selectedSeatId] === '남' ? "bg-blue-600 border-blue-400" : "bg-white/5 border-transparent hover:bg-white/10")}>남학생용</button>
                                        <button onClick={() => toggleDesignation(selectedSeatId, '여')} className={cn("flex-1 text-[10px] py-2 rounded-lg font-bold border transition-all", seatDesignations[selectedSeatId] === '여' ? "bg-pink-600 border-pink-400" : "bg-white/5 border-transparent hover:bg-white/10")}>여학생용</button>
                                    </div>
                                </div>
                            </div>
                        </section>
                    )}
                </aside>

                <main className="flex-1 overflow-auto bg-[#f1f5f9] relative">
                    <div className="p-12 w-fit">
                        <Motion.div
                            ref={canvasRef}
                            animate={mainControls}
                            className="relative w-[1600px] h-[1000px] bg-white rounded-[3rem] shadow-2xl border border-white p-12"
                        >
                            <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-12 bg-gray-800 text-white rounded-b-2xl flex items-center justify-center font-bold tracking-widest text-sm shadow-xl z-20">
                                교 탁 (Teacher)
                            </div>

                            <div className="relative w-full h-full pt-12 grid-pattern">
                                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                                    <SortableContext items={seats.map(s => s.id)} strategy={rectSortingStrategy}>
                                        {seats.map(seat => (
                                            <div key={seat.id} className="absolute transition-all duration-700" style={{ left: seat.x, top: seat.y, width: 105, height: 85 }}>
                                                <SeatCard
                                                    {...seat}
                                                    seatNumber={seat.num}
                                                    student={assignments[seat.id]}
                                                    isFixed={!!fixedSeats[seat.id]}
                                                    isSelected={selectedSeatId === seat.id}
                                                    designation={seatDesignations[seat.id]}
                                                    onToggleFix={toggleFixedSeat}
                                                    onClick={setSelectedSeatId}
                                                    isCovered={options.isCoverEffect && !uncoveredSeats[seat.id]}
                                                    onReveal={revealSeat}
                                                />
                                            </div>
                                        ))}
                                    </SortableContext>
                                </DndContext>
                            </div>
                        </Motion.div>
                    </div>

                    {/* --- History Load Overlay --- */}
                    <AnimatePresence>
                        {showHistory && (
                            <Motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                className="absolute inset-0 z-[100] bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-8"
                                onClick={() => setShowHistory(false)}
                            >
                                <Motion.div
                                    initial={{ scale: 0.9, y: 20 }}
                                    animate={{ scale: 1, y: 0 }}
                                    className="bg-white w-full max-w-lg rounded-[2.5rem] shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
                                    onClick={e => e.stopPropagation()}
                                >
                                    <div className="p-6 bg-gradient-to-r from-indigo-600 to-blue-600 text-white flex justify-between items-center">
                                        <div>
                                            <h2 className="text-xl font-black">지난 배치 불러오기</h2>
                                            <p className="text-xs opacity-70 font-medium tracking-tight">구글 시트에 저장된 과거 기록을 확인하세요.</p>
                                        </div>
                                        <button onClick={() => setShowHistory(false)} className="p-2 hover:bg-white/20 rounded-full transition-colors">
                                            <X size={20} />
                                        </button>
                                    </div>
                                    <div className="flex-1 overflow-y-auto p-4 space-y-2">
                                        {historyList.length > 0 ? historyList.map(name => (
                                            <button
                                                key={name}
                                                onClick={() => handleLoadHistoryItem(name)}
                                                className="w-full flex items-center justify-between p-4 bg-gray-50 hover:bg-indigo-50 border border-gray-100 hover:border-indigo-200 rounded-2xl transition-all group"
                                            >
                                                <div className="flex items-center gap-3">
                                                    <div className="w-10 h-10 bg-white rounded-xl shadow-sm flex items-center justify-center text-indigo-500">
                                                        <CheckCircle2 size={24} />
                                                    </div>
                                                    <div className="text-left">
                                                        <div className="font-bold text-gray-800 text-sm group-hover:text-indigo-700">{name}</div>
                                                        <div className="text-[10px] text-gray-400 font-medium">눌러서 이 배치를 불러와요</div>
                                                    </div>
                                                </div>
                                                <ChevronRight size={16} className="text-gray-300 group-hover:text-indigo-400 group-hover:translate-x-1 transition-all" />
                                            </button>
                                        )) : (
                                            <div className="h-40 flex flex-col items-center justify-center text-gray-400 italic text-sm">
                                                저장된 기록이 없어요. 시트저장을 누르면 여기에 쌓여요.
                                            </div>
                                        )}
                                    </div>
                                </Motion.div>
                            </Motion.div>
                        )}
                    </AnimatePresence>
                    {/* --- Countdown Overlay --- */}
                    <AnimatePresence>
                        {countdown && (
                            <Motion.div
                                initial={{ opacity: 0, scale: 0.5 }}
                                animate={{ opacity: 1, scale: 1.2 }}
                                exit={{ opacity: 0, scale: 2 }}
                                className="absolute inset-0 z-[200] flex items-center justify-center pointer-events-none"
                            >
                                <Motion.div
                                    key={countdown}
                                    initial={{ y: 50, opacity: 0 }}
                                    animate={{ y: 0, opacity: 1 }}
                                    className="text-[200px] font-black text-indigo-600 filter drop-shadow-[0_10px_10px_rgba(0,0,0,0.2)]"
                                    style={{ WebkitTextStroke: '4px white' }}
                                >
                                    {countdown}
                                </Motion.div>
                            </Motion.div>
                        )}
                    </AnimatePresence>
                </main>
            </div>

            <footer className="h-10 bg-white border-t flex items-center px-6 text-[11px] text-gray-400 shrink-0 z-30 justify-between">
                <div className="flex items-center gap-5">
                    <span className="flex items-center gap-1 font-bold text-gray-500"><Users size={12} /> {stats.total}명</span>
                    <div className="flex gap-2">
                        <span className="text-blue-500 font-bold">남 {stats.male}</span>
                        <span className="text-pink-500 font-bold">여 {stats.female}</span>
                    </div>
                    <span className="flex items-center gap-1 text-red-500 font-bold"><Lock size={12} /> 고정 {stats.fixed}</span>
                </div>
                <div>ClassSeat Manager <span className="text-indigo-600 font-black">v3.1</span></div>
            </footer>
        </div>
    );
}
