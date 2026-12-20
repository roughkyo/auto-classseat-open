import React, { useState, useEffect, useMemo, useRef, useCallback, useLayoutEffect } from 'react';
import Podium from '../components/seat/Podium';
import { DndContext, closestCenter, pointerWithin, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext } from '@dnd-kit/sortable';
import { Link } from 'react-router-dom';
import { Loader2, X, Lock, ChevronRight } from 'lucide-react';
import { motion as Motion, useAnimation, AnimatePresence, useReducedMotion } from 'framer-motion';
import html2canvas from 'html2canvas';

import { SeatCard } from '../components/seat/SeatCard';
import SplatCountdown from '../components/effects/SplatCountdown';
import CelebrationLayer from '../components/effects/CelebrationLayer';
import { HelpModal } from '../components/HelpModal';
import RuleCheckPanel from '../components/RuleCheckPanel';
import { api, ApiError, SettingsModal, DataSourceCard, PLATFORM } from '@platform';
import { buildRules, summarizeNoteRules } from '../lib/noteParser';
import { toast } from '../lib/toastStore';
import { useSeatLogic } from '../hooks/useSeatLogic';
import { useStore } from '../store';
import { cn } from '../lib/utils';
import { RollingNumber } from '../components/ui/RollingNumber';
import { ThemeIconToggle } from '../components/ui/ThemeToggle';
import { PodiumToggle } from '../components/ui/PodiumToggle';
import { toViewPosition, computeStageLayout } from '../lib/viewTransform';

import * as sfx from '../components/effects/sfx';

const IS_LOCAL = PLATFORM === 'local';

// 좌석 한 칸의 표시 크기와 화면 맞춤 여백(좌표 데이터는 그대로, 표시 배율만 바꾼다)
const SEAT_W = 105;
const SEAT_H = 85;
const STAGE_PAD = 32;
const DESK_H = 112;
const TOP_PAD = 20;
const DESK_GAP = 28;
const MAX_SCALE = 1.75;
const MIN_SCALE = 0.3;
const MARGIN = 32;
const SEAT_SIZE = { w: SEAT_W, h: SEAT_H };
const STAGE_CONST = { topPad: TOP_PAD, deskH: DESK_H, deskGap: DESK_GAP, stagePad: STAGE_PAD };

// 플랫폼별 안내 문구
const TEXT = IS_LOCAL ? {
    loadFail: '엑셀 데이터를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    reloaded: (n) => `엑셀을 다시 불러왔어요 · 학생 ${n}명`,
    emptyStudents: '학생 명단이 비어 있어요. 학생명렬.xlsx에 학생을 입력한 뒤 시트 다시 불러오기를 눌러 주세요.',
    reloadTitle: '학생명렬.xlsx에서 학생 명렬과 히든 시트 규칙을 다시 읽어 와요',
    saved: (name) => (name ? `'${name}' 탭으로 자리배치_기록.xlsx에 저장했어요` : '자리배치_기록.xlsx에 저장했어요'),
    saveFail: '기록을 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    saveButton: '기록저장',
    historyDesc: '자리배치_기록.xlsx에 저장된 과거 기록을 확인하세요.',
    historyEmpty: '저장된 기록이 없어요. 기록저장을 누르면 여기에 쌓여요.',
} : {
    loadFail: '시트 데이터를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    reloaded: (n) => `시트를 다시 불러왔어요 · 학생 ${n}명`,
    emptyStudents: '학생 명단이 비어 있어요. 설정에서 시트를 연결해 주세요.',
    reloadTitle: '시트에서 학생 명렬과 히든 시트 규칙을 다시 읽어 와요',
    saved: (name) => (name ? `'${name}' 시트에 저장했어요` : '시트에 저장했어요'),
    saveFail: '시트에 저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.',
    saveButton: '시트저장',
    historyDesc: '구글 시트에 저장된 과거 기록을 확인하세요.',
    historyEmpty: '저장된 기록이 없어요. 시트저장을 누르면 여기에 쌓여요.',
};

const errorMessage = (e, fallback) => (e instanceof ApiError ? e.message : fallback);

// 좌석 표시 배율로 드래그 이동량을 보정한다(화면 픽셀 → 좌석 좌표 단위)
const makeScaleModifier = (scale) => ({ transform }) => ({
    ...transform,
    x: transform.x / scale,
    y: transform.y / scale,
});

// 배율된 캔버스에서는 포인터 아래의 좌석을 우선으로 드롭 대상을 잡는다
const collisionDetection = (args) => {
    const hits = pointerWithin(args);
    return hits.length > 0 ? hits : closestCenter(args);
};

// 다른 좌석이 밀려나지 않게 한다(드롭하면 두 좌석이 서로 바뀐다)
const noShiftStrategy = () => null;

const OPTION_ROWS = [
    { label: '덮개 효과', key: 'isCoverEffect' },
    { label: '이전 자리 안앉기', key: 'avoidPrevSeat' },
    { label: '이전 짝궁 안만나기', key: 'avoidPrevPartner' },
    { label: '자동 남녀 배치', key: 'autoGenderMix' },
    { label: '효과음 켜기', key: 'isSoundEnabled' },
];

const NOTE_GROUPS = [
    { key: 'first', label: '맨앞' },
    { key: 'front', label: '앞자리' },
    { key: 'preferBack', label: '뒷자리 선호' },
    { key: 'noBack', label: '뒷줄 제외' },
    { key: 'pairs', label: '희망짝' },
];

// 좌석 카드 이름 아래에 보일 한 단어(우선순위 순)
const SEAT_NOTE_LABEL = { first: '맨앞', front: '앞자리', noBack: '뒷줄 제외', preferBack: '뒷자리', pairs: '짝 희망' };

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
    const [showRuleCheck, setShowRuleCheck] = useState(false);
    const [ruleCheck, setRuleCheck] = useState(null); // 마지막 '새 자리 배치'의 solver 결과 전체
    const [countdown, setCountdown] = useState(null);
    const [celebrate, setCelebrate] = useState(0); // 캐릭터 축하 연출 트리거(숫자가 늘 때마다 재생)
    const [viewport, setViewport] = useState({ w: 0, h: 0 });

    const stageRef = useRef(null);
    const viewportRef = useRef(null);
    const mainControls = useAnimation();
    const reduceMotion = useReducedMotion();

    const {
        seats, studentCount, assignments, setAssignments, commitArrangement, fixedSeats, toggleFixedSeat,
        seatDesignations, toggleDesignation, selectedSeatId, setSelectedSeatId, resetLayout,
        options, setOptions, uncoveredSeats, revealSeat, resetUncovered,
        podiumPosition, setPodiumPosition
    } = useStore();

    const { solveArrangement } = useSeatLogic();
    // 로컬판은 설정이 없으므로 항상 '설정됨'. 엑셀 파일 문제는 불러오기 오류 배너가 알려 준다.
    const configured = IS_LOCAL || api.isConfigured();

    // --- 사운드: 앱에 넣은 Pixabay MP3. 종류: countdown / impact / charPop / cheer / trailerStart(배경음) ---
    const playSound = (type, arg) => {
        // 기존 저장 데이터에 isSoundEnabled가 없으면(undefined) 켜진 것으로 본다
        if (useStore.getState().options?.isSoundEnabled === false) return;
        sfx[type]?.(arg);
    };

    // --- 데이터 불러오기(처음, 설정 저장 뒤, 다시 시도에서 공용) ---
    const loadData = useCallback(async () => {
        if (!IS_LOCAL && !api.isConfigured()) {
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
            const warnings = Array.isArray(data.warnings) ? data.warnings : [];
            if (warnings.length > 0) {
                const more = warnings.length > 3 ? ` (외 ${warnings.length - 3}건)` : '';
                toast.warning(warnings.slice(0, 3).join(' / ') + more);
            }
            return { ok: true, count: list.length, warned: warnings.length > 0 };
        } catch (e) {
            console.error('Init Error', e);
            const message = errorMessage(e, TEXT.loadFail);
            setLoadError(message);
            return { ok: false, message };
        } finally {
            setDataLoading(false);
        }
    }, []);

    // 시트를 고친 뒤 새로고침 없이 최신 명단·hidden 규칙을 다시 읽는다.
    const handleReloadSheet = useCallback(async () => {
        if (!IS_LOCAL && !api.isConfigured()) {
            setShowSettingsModal(true);
            return;
        }
        const result = await loadData();
        if (result?.ok && result.count > 0) toast.success(TEXT.reloaded(result.count));
        else if (result?.ok) toast.info(TEXT.emptyStudents);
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

    // --- 화면 맞춤: 캔버스 영역 크기를 지켜보며 배율만 계산한다 ---
    useLayoutEffect(() => {
        const el = viewportRef.current;
        if (!el) return undefined;
        const measure = () => setViewport({ w: el.clientWidth, h: el.clientHeight });
        measure();
        if (typeof ResizeObserver === 'undefined') {
            window.addEventListener('resize', measure);
            return () => window.removeEventListener('resize', measure);
        }
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    // 화면 표시용 무대 계산. 좌표 데이터는 건드리지 않고, 교탁 아래 모드에서는 180° 회전한 위치에 그린다.
    const stage = useMemo(
        () => computeStageLayout(seats, SEAT_SIZE, podiumPosition, STAGE_CONST),
        [seats, podiumPosition],
    );
    const viewPos = useMemo(() => {
        const map = {};
        seats.forEach((seat) => {
            const p = toViewPosition(seat, stage.bounds, podiumPosition, SEAT_SIZE);
            map[seat.id] = { left: p.x + stage.offX, top: p.y + stage.offY };
        });
        return map;
    }, [seats, stage, podiumPosition]);

    const scale = useMemo(() => {
        if (!viewport.w || !viewport.h) return 1;
        const s = Math.min((viewport.w - MARGIN * 2) / stage.w, (viewport.h - MARGIN * 2) / stage.h);
        return Math.max(MIN_SCALE, Math.min(MAX_SCALE, s));
    }, [viewport, stage]);

    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
    const dndModifiers = useMemo(() => [makeScaleModifier(scale)], [scale]);

    const handleDragEnd = (event) => {
        const { active, over } = event;
        if (over && active.id !== over.id) {
            const newMap = { ...assignments };
            const source = assignments[active.id];
            const target = assignments[over.id];
            if (target) newMap[active.id] = target; else delete newMap[active.id];
            if (source) newMap[over.id] = source; else delete newMap[over.id];
            setAssignments(newMap);
            setRuleCheck(null); // 손으로 바꾼 배치는 점검 결과와 달라진다
        }
    };

    const handleShuffle = async () => {
        if (loading) return;
        if (students.length === 0) {
            toast.info(TEXT.emptyStudents);
            return;
        }
        if (seats.length === 0) {
            toast.info('좌석이 없어요. 레이아웃에서 좌석을 만들어 주세요.');
            return;
        }
        try {
            setLoading(true);
            resetUncovered();

            // 0. 영화 트레일러 배경음(추첨 시작부터 깔고, 연출 뒤 서서히 줄인다)
            // 효과음이 꺼져 있으면 배경음도 틀지 않는다
            const trailerId = useStore.getState().options?.isSoundEnabled === false ? null : sfx.trailerStart();

            // 1. 카운트다운
            for (let i = 3; i > 0; i--) {
                setCountdown(i);
                playSound('countdown', i);
                await new Promise((r) => setTimeout(r, 800));
            }
            setCountdown(null);
            playSound('impact');

            // 2. 화면 흔들림(모션 줄이기 설정이면 건너뜀)
            if (!reduceMotion) {
                mainControls.start({
                    x: [-14, 14, -10, 10, -5, 5, 0],
                    y: [10, -14, 8, -10, 4, -4, 0],
                    transition: { duration: 0.5, ease: 'easeInOut' }
                });
            }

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
            setRuleCheck(result);

            if (result.unplaced?.length > 0) {
                toast.warning(`${result.unplaced.length}명이 좌석 부족으로 배치되지 않았어요`);
            }
            const kept = result.satisfied?.length ?? 0;
            const missed = result.unmet?.length ?? 0;
            const asked = kept + missed;
            if (asked > 0) {
                if (missed === 0) toast.success(`요청 ${asked}개를 모두 지켰어요`);
                else toast.info(`요청 ${asked}개 중 ${kept}개를 지켰어요 · 규칙 점검에서 확인`);
            }

            // 3. 캐릭터 축하 연출(모션 줄이기 설정이면 컴포넌트가 약식으로 보여 준다)
            setCelebrate((n) => n + 1);
            setTimeout(() => playSound('charPop', 0), 100);
            setTimeout(() => playSound('charPop', 1), 300);
            setTimeout(() => playSound('charPop', 2), 500);
            setTimeout(() => playSound('cheer'), 1400);
            if (trailerId !== null) setTimeout(() => sfx.trailerFadeOut(trailerId, 2000), 5000);
        } catch (err) {
            console.error(err);
            sfx.trailerStop(0); // 오류가 나면 배경음을 바로 끈다
            toast.error('배치 중 오류가 발생했어요. 다시 시도해 주세요.');
        } finally {
            setCountdown(null);
            setLoading(false);
        }
    };

    const handleSaveAsImage = async () => {
        if (!stageRef.current) return;
        try {
            setActionLoading('image');
            const canvas = await html2canvas(stageRef.current, {
                backgroundColor: '#EFEDE8',
                scale: 2,
                useCORS: true,
                logging: false,
                width: stage.w,
                height: stage.h,
                // 화면 맞춤 배율은 저장 이미지에 넣지 않는다(원래 크기로 그린다)
                onclone: (_doc, el) => { el.style.transform = 'none'; },
            });
            const imageData = canvas.toDataURL('image/png');
            const now = new Date();
            const dateStr = `${now.getMonth() + 1}${now.getDate()}_${now.getHours()}${now.getMinutes()}`;
            const fileName = `자리배치${podiumPosition === 'bottom' ? '_교탁아래' : ''}_${dateStr}.png`;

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
            toast.success(TEXT.saved(sheetName));
        } catch (e) {
            console.error(e);
            toast.error(errorMessage(e, TEXT.saveFail));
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
            if (Object.keys(newAssignments).length === 0) {
                toast.error('불러온 기록의 학생이 지금 명단에 없어요. 명단이 바뀌었는지 확인해 주세요.');
                return;
            }
            setAssignments(newAssignments);
            setRuleCheck(null);
            setShowHistory(false);
            if (missed > 0) toast.warning(`'${sheetName}' 배치를 불러왔어요 · ${missed}명은 지금 명단에 없어 비워 뒀어요`);
            else toast.success(`'${sheetName}' 배치를 불러왔어요`);
        } catch (e) {
            console.error(e);
            toast.error(errorMessage(e, '배치를 불러오지 못했어요.'));
        } finally {
            setLoading(false);
        }
    };

    // 특이사항(학생 명렬의 details)만 요약한다. hidden 시트 규칙은 넣지 않는다.
    const noteSummary = useMemo(() => summarizeNoteRules(students), [students]);
    const hasNotes = NOTE_GROUPS.some((g) => (noteSummary[g.key] || []).length > 0);
    // 이름 → 좌석 카드에 붙일 한 단어
    const seatNoteByName = useMemo(() => {
        const map = new Map();
        ['first', 'front', 'noBack', 'preferBack', 'pairs'].forEach((key) => {
            (noteSummary[key] || []).forEach((item) => {
                const name = String(item).split('·')[0];
                if (!map.has(name)) map.set(name, SEAT_NOTE_LABEL[key]);
            });
        });
        return map;
    }, [noteSummary]);

    const stats = useMemo(() => ({
        total: students.length,
        male: students.filter((s) => s.gender === '남').length,
        female: students.filter((s) => s.gender === '여').length,
        fixed: Object.values(fixedSeats).filter(Boolean).length
    }), [students, fixedSeats]);

    const selectedStudent = assignments[selectedSeatId];
    const selectedSeat = seats.find((s) => s.id === selectedSeatId);
    const seatMismatch = !dataLoading && !loadError && students.length > 0 && seats.length !== students.length;

    const satisfiedCount = ruleCheck ? (ruleCheck.satisfied?.length ?? 0) : 0;
    const unmetCount = ruleCheck ? (ruleCheck.unmet?.length ?? 0) : 0;
    const ruleTotal = satisfiedCount + unmetCount;

    const emptyCanvas = !dataLoading && seats.length === 0;

    return (
        <div className="flex h-screen flex-col overflow-hidden bg-paper font-sans select-none">
            <HelpModal isOpen={showHelpModal} onClose={() => setShowHelpModal(false)} />
            {showSettingsModal && <SettingsModal onClose={() => setShowSettingsModal(false)} onSaved={loadData} />}
            <RuleCheckPanel open={showRuleCheck} onClose={() => setShowRuleCheck(false)} result={ruleCheck} />

            <header className="z-30 flex h-16 shrink-0 items-center justify-between px-6">
                <div className="flex items-baseline gap-3">
                    <h1 className="text-[28px] font-extrabold leading-none tracking-tight">ClassSeat</h1>
                    {students.length > 0 && (
                        <span className="text-[14px] font-normal text-ink-3">학생 <RollingNumber value={students.length} className="font-semibold text-ink-2" />명</span>
                    )}
                </div>
                <div className="flex items-center gap-1">
                    <ThemeIconToggle className="mr-1" />
                    <button type="button" onClick={() => setShowHelpModal(true)} className="btn-text">사용법</button>
                    <button type="button" onClick={() => setShowSettingsModal(true)} className="btn-text">설정</button>
                </div>
            </header>

            {/* 상태 배너: 설정 전 / 불러오기 오류 / 좌석 수 불일치 */}
            {!configured && (
                <div role="status" className="band band-info shrink-0">
                    <span>시작하려면 설정에서 웹앱 주소와 토큰을 입력하세요.</span>
                    <button type="button" onClick={() => setShowSettingsModal(true)} className="btn-text">설정 열기</button>
                </div>
            )}
            {configured && loadError && (
                <div role="alert" className="band band-danger shrink-0">
                    <span>{loadError}</span>
                    <div className="flex shrink-0 items-center gap-1">
                        <button type="button" onClick={loadData} disabled={dataLoading} className="btn-text">
                            {dataLoading && <Loader2 size={14} className="animate-spin" />}다시 시도
                        </button>
                        <button type="button" onClick={() => setShowSettingsModal(true)} className="btn-text">설정</button>
                    </div>
                </div>
            )}
            {seatMismatch && (
                <div role="status" className="band band-warn shrink-0">
                    <span>학생 {students.length}명 · 좌석 {seats.length}석으로 서로 달라요.</span>
                    <button
                        type="button"
                        onClick={() => { resetLayout(students.length); toast.success(`좌석을 ${students.length}석으로 다시 만들었어요`); }}
                        className="btn-text"
                    >
                        학생 수에 맞게 좌석 다시 만들기
                    </button>
                </div>
            )}

            <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
                <aside className="z-20 flex max-h-[44vh] w-full shrink-0 flex-col overflow-y-auto px-4 py-4 md:max-h-none md:w-[312px]">
                    <section className="panel-section">
                        <button
                            type="button"
                            onClick={handleShuffle}
                            disabled={loading || dataLoading}
                            className="btn btn-primary btn-lg btn-block"
                        >
                            {loading && <Loader2 size={16} className="animate-spin" />}
                            {loading ? '배치 중…' : '새 자리 배치'}
                        </button>
                    </section>

                    <section className="panel-section list-group">
                        <h2 className="panel-title">배치 보조</h2>
                        <ul className="-mx-4 divide-y-[.5px] divide-line">
                            <li>
                                <Link to="/layout" className="list-row">
                                    <span>레이아웃</span>
                                    <ChevronRight size={16} strokeWidth={2} className="text-ink-3" aria-hidden="true" />
                                </Link>
                            </li>
                            <li>
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (window.confirm('배치와 고정·지정 설정을 모두 초기화할까요?')) {
                                            resetLayout(students.length || studentCount);
                                            setRuleCheck(null);
                                        }
                                    }}
                                    className="list-row"
                                >
                                    <span>초기화</span>
                                </button>
                            </li>
                            <li>
                                <button
                                    type="button"
                                    onClick={() => setShowRuleCheck(true)}
                                    disabled={!ruleCheck}
                                    title={ruleCheck ? '마지막 배치에서 지킨 요청과 못 지킨 요청을 확인해요' : '새 자리 배치를 하면 점검할 수 있어요'}
                                    className="list-row"
                                >
                                    <span>규칙 점검</span>
                                    <span className="flex items-center gap-1.5">
                                        {ruleCheck && ruleTotal > 0 && (
                                            <span className={cn('text-[15px] font-bold', unmetCount > 0 ? 'text-warn' : 'text-ok')}>
                                                <RollingNumber value={satisfiedCount} />/{ruleTotal}
                                            </span>
                                        )}
                                        <ChevronRight size={16} strokeWidth={2} className="text-ink-3" aria-hidden="true" />
                                    </span>
                                </button>
                            </li>
                        </ul>
                    </section>

                    <section className="panel-section list-group">
                        <h2 className="panel-title">데이터</h2>
                        <ul className="-mx-4 divide-y-[.5px] divide-line">
                            <li>
                                <button
                                    type="button"
                                    onClick={handleReloadSheet}
                                    disabled={dataLoading || !!actionLoading}
                                    title={TEXT.reloadTitle}
                                    className="list-row"
                                >
                                    <span>{dataLoading ? '불러오는 중…' : '시트 다시 불러오기'}</span>
                                    {dataLoading && <Loader2 size={14} className="animate-spin text-ink-3" />}
                                </button>
                            </li>
                            <li>
                                <button type="button" onClick={handleSaveAsImage} disabled={!!actionLoading} className="list-row">
                                    <span>이미지로 저장</span>
                                    {actionLoading === 'image' && <Loader2 size={14} className="animate-spin text-ink-3" />}
                                </button>
                            </li>
                            <li>
                                <button type="button" onClick={handleSaveToSheet} disabled={!!actionLoading} className="list-row">
                                    <span>{TEXT.saveButton}</span>
                                    {actionLoading === 'sheet' && <Loader2 size={14} className="animate-spin text-ink-3" />}
                                </button>
                            </li>
                            <li>
                                <button type="button" onClick={handleOpenHistory} disabled={!!actionLoading} className="list-row">
                                    <span>불러오기</span>
                                    {actionLoading === 'load' ? <Loader2 size={14} className="animate-spin text-ink-3" /> : <ChevronRight size={16} strokeWidth={2} className="text-ink-3" aria-hidden="true" />}
                                </button>
                            </li>
                        </ul>
                    </section>

                    <section className="panel-section">
                        <h2 className="panel-title">옵션</h2>
                        <div>
                            <div className="flex items-center justify-between gap-3 py-2">
                                <span id="podium-label" className="text-[15px]">교탁 위치</span>
                                <PodiumToggle value={podiumPosition} onChange={setPodiumPosition} />
                            </div>
                            <p className="pb-2 text-[12px] leading-relaxed text-ink-3">
                                아래: 교탁에서 학생을 바라보는 선생님 시점
                            </p>
                            {OPTION_ROWS.map((opt) => (
                                <label key={opt.key} className="switch-row">
                                    <span>{opt.label}</span>
                                    <input
                                        type="checkbox"
                                        role="switch"
                                        className="switch"
                                        checked={options[opt.key] !== false}
                                        onChange={(e) => setOptions({ [opt.key]: e.target.checked })}
                                    />
                                </label>
                            ))}
                        </div>
                    </section>

                    <section className="panel-section">
                        <h2 className="panel-title">특이사항 반영</h2>
                        {!hasNotes ? (
                            <p className="text-[12px] leading-relaxed text-ink-3">
                                학생 명렬의 특이사항에 '맨앞', '시력', '뒷줄 제외', '○○와 짝' 같은 말을 적으면 여기에 정리돼요.
                            </p>
                        ) : (
                            <dl className="space-y-2">
                                {NOTE_GROUPS.map(({ key, label }) => {
                                    const items = noteSummary[key] || [];
                                    if (items.length === 0) return null;
                                    return (
                                        <div key={key} className="flex gap-3 text-[13px]">
                                            <dt className="w-[72px] shrink-0 text-ink-3">{label}</dt>
                                            <dd className="min-w-0 text-ink">{items.map((n) => String(n).replace('·', ' · ')).join(', ')}</dd>
                                        </div>
                                    );
                                })}
                            </dl>
                        )}
                    </section>

                    <section className="panel-section">
                        <DataSourceCard />
                    </section>
                </aside>

                <main className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-sunken">
                    {/* 교실 캔버스: 좌석 좌표는 그대로 두고 표시 배율만 맞춘다(아래 56px은 선택 도구 자리) */}
                    <div ref={viewportRef} className="absolute inset-x-0 top-0 bottom-14 flex items-center justify-center">
                        <Motion.div
                            animate={mainControls}
                            style={{ width: stage.w * scale, height: stage.h * scale }}
                            className="relative shrink-0"
                        >
                            <div
                                ref={stageRef}
                                className="absolute left-0 top-0 bg-sunken"
                                style={{ width: stage.w, height: stage.h, transform: `scale(${scale})`, transformOrigin: '0 0' }}
                            >
                                {seats.length > 0 && (
                                    <div
                                        className="seat-slot absolute"
                                        style={{ left: '50%', top: stage.podiumTop, width: 400, height: DESK_H, marginLeft: -200 }}
                                        data-podium-wrap=""
                                    >
                                        <Podium style={{ left: 0, top: 0, width: 400 }} />
                                    </div>
                                )}

                                <DndContext
                                    sensors={sensors}
                                    collisionDetection={collisionDetection}
                                    modifiers={dndModifiers}
                                    onDragEnd={handleDragEnd}
                                >
                                    <SortableContext items={seats.map((s) => s.id)} strategy={noShiftStrategy}>
                                        {seats.map((seat) => (
                                            <div
                                                key={seat.id}
                                                className="seat-slot absolute"
                                                data-seat-id={seat.id}
                                                style={{ ...viewPos[seat.id], width: SEAT_W, height: SEAT_H }}
                                            >
                                                <SeatCard
                                                    {...seat}
                                                    seatNumber={seat.num}
                                                    student={assignments[seat.id]}
                                                    isFixed={!!fixedSeats[seat.id]}
                                                    isSelected={selectedSeatId === seat.id}
                                                    designation={seatDesignations[seat.id]}
                                                    noteLabel={assignments[seat.id] ? seatNoteByName.get(String(assignments[seat.id].name ?? '').trim()) : undefined}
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

                    {emptyCanvas && (
                        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-center">
                            <p className="text-[20px] font-semibold">표시할 좌석이 없어요</p>
                            <p className="text-[14px] text-ink-2">
                                {!configured
                                    ? '설정에서 시트를 연결하면 학생 명단과 좌석이 여기에 나타나요.'
                                    : loadError
                                        ? '학생 명단을 불러온 뒤 좌석이 만들어져요.'
                                        : '레이아웃에서 좌석을 만들거나, 학생 명단을 채운 뒤 다시 불러오세요.'}
                            </p>
                        </div>
                    )}

                    {/* 선택한 좌석 도구 */}
                    <AnimatePresence>
                        {selectedSeatId && selectedSeat && (
                            <Motion.div
                                initial={{ opacity: 0, y: reduceMotion ? 0 : 16, scale: reduceMotion ? 1 : 0.96 }}
                                animate={{ opacity: 1, y: 0, scale: 1 }}
                                exit={{ opacity: 0, y: reduceMotion ? 0 : 8, scale: reduceMotion ? 1 : 0.98 }}
                                transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 34 }}
                                className="absolute bottom-4 left-1/2 z-30 flex -translate-x-1/2 flex-wrap items-center justify-center gap-x-3 gap-y-2 rounded-[28px] bg-[var(--material)] py-2 pl-5 pr-2 max-w-[calc(100%-24px)] shadow-float backdrop-blur-xl backdrop-saturate-150"
                                role="group"
                                aria-label="선택한 좌석"
                            >
                                <div className="flex items-baseline gap-2">
                                    <span className="text-[12px] text-ink-3">{selectedSeat.num}번</span>
                                    <span className="text-[14px] font-semibold">
                                        {selectedStudent ? selectedStudent.name : '빈 자리'}
                                    </span>
                                </div>
                                <span className="h-5 w-px bg-line" aria-hidden="true" />
                                <button
                                    type="button"
                                    onClick={() => toggleFixedSeat(selectedSeatId)}
                                    aria-pressed={!!fixedSeats[selectedSeatId]}
                                    className={cn('btn', fixedSeats[selectedSeatId] && 'btn-tint')}
                                >
                                    <Lock size={14} strokeWidth={1.5} />
                                    {fixedSeats[selectedSeatId] ? '고정 해제' : '자리 고정'}
                                </button>
                                <div className="flex gap-1" role="group" aria-label="학생석 지정">
                                    <button
                                        type="button"
                                        onClick={() => toggleDesignation(selectedSeatId, '남')}
                                        aria-pressed={seatDesignations[selectedSeatId] === '남'}
                                        className={cn('btn', seatDesignations[selectedSeatId] === '남' && 'btn-tint')}
                                    >
                                        남학생석
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => toggleDesignation(selectedSeatId, '여')}
                                        aria-pressed={seatDesignations[selectedSeatId] === '여'}
                                        className={cn('btn', seatDesignations[selectedSeatId] === '여' && 'btn-tint')}
                                    >
                                        여학생석
                                    </button>
                                </div>
                                <button type="button" onClick={() => setSelectedSeatId(null)} aria-label="좌석 선택 해제" className="icon-btn">
                                    <X size={16} strokeWidth={1.5} />
                                </button>
                            </Motion.div>
                        )}
                    </AnimatePresence>

                    {/* --- 지난 배치 불러오기 --- */}
                    <AnimatePresence>
                        {showHistory && (
                            <Motion.div
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.15 }}
                                className="modal-backdrop"
                                style={{ position: 'absolute', zIndex: 100 }}
                                onClick={() => setShowHistory(false)}
                            >
                                <Motion.div
                                    role="dialog"
                                    aria-modal="true"
                                    aria-label="지난 배치 불러오기"
                                    initial={{ opacity: 0, y: reduceMotion ? 0 : 8 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ duration: 0.18, ease: [0.2, 0.7, 0.2, 1] }}
                                    className="modal"
                                    style={{ maxHeight: '80%' }}
                                    onClick={(e) => e.stopPropagation()}
                                >
                                    <div className="modal-head">
                                        <div>
                                            <h2 className="modal-title">지난 배치 불러오기</h2>
                                            <p className="modal-sub">{TEXT.historyDesc}</p>
                                        </div>
                                        <button type="button" onClick={() => setShowHistory(false)} aria-label="닫기" className="icon-btn">
                                            <X size={18} strokeWidth={1.5} />
                                        </button>
                                    </div>
                                    <div className="modal-body">
                                        {historyList.length > 0 ? (
                                            <ul className="divide-y divide-line border-y border-line">
                                                {historyList.map((name) => (
                                                    <li key={name}>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleLoadHistoryItem(name)}
                                                            className="flex w-full items-center justify-between px-1 py-3 text-left text-[14px] transition-colors hover:bg-sunken"
                                                        >
                                                            <span className="font-medium">{name}</span>
                                                            <span className="text-[12px] text-ink-3">불러오기</span>
                                                        </button>
                                                    </li>
                                                ))}
                                            </ul>
                                        ) : (
                                            <p className="py-8 text-center text-[14px] text-ink-2">{TEXT.historyEmpty}</p>
                                        )}
                                    </div>
                                </Motion.div>
                            </Motion.div>
                        )}
                    </AnimatePresence>

                    {/* --- 스플랫 카운트다운 --- */}
                    <SplatCountdown value={countdown} reduceMotion={reduceMotion} />

                    {/* --- 캐릭터 축하 연출(화면 전체 오버레이, stageRef 바깥이라 이미지 저장에 안 찍힌다) --- */}
                    <CelebrationLayer play={celebrate} reduceMotion={reduceMotion} />
                </main>
            </div>

            <footer className="z-30 flex h-9 shrink-0 items-center justify-between px-6 text-[13px] text-ink-2">
                <div className="flex items-center gap-5">
                    <span>학생 <RollingNumber value={stats.total} />명</span>
                    <span className="flex items-center gap-1.5"><span className="dot dot-m" aria-hidden="true" />남 <RollingNumber value={stats.male} /></span>
                    <span className="flex items-center gap-1.5"><span className="dot dot-f" aria-hidden="true" />여 <RollingNumber value={stats.female} /></span>
                    <span>고정 <RollingNumber value={stats.fixed} /></span>
                </div>
                <span className="text-ink-3">ClassSeat v3.2</span>
            </footer>
        </div>
    );
}
