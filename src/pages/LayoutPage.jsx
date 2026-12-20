import React, { useState, useEffect, useRef } from 'react';
import Podium from '../components/seat/Podium';
import {
    DndContext,
    useSensor,
    useSensors,
    PointerSensor,
    useDraggable
} from '@dnd-kit/core';
import { createSnapModifier } from '@dnd-kit/modifiers';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { useStore } from '../store';
import { cn } from '../lib/utils';
import { toast } from '../lib/toastStore';
import { RollingNumber } from '../components/ui/RollingNumber';
import { ThemeIconToggle } from '../components/ui/ThemeToggle';

const DESK_W = 105;
const DESK_H = 85;

function DraggableDesk({ id, num, x, y, isSelected, onClick }) {
    const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
        id: id,
        data: { x, y }
    });

    const style = transform ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
        zIndex: 50
    } : { zIndex: 10 };

    const handleMouseDown = (e) => {
        e.stopPropagation();
        if (e.shiftKey || e.ctrlKey || e.metaKey) {
            onClick(id, true);
        } else if (!isSelected) {
            onClick(id, false);
        }
    };

    return (
        <div
            ref={setNodeRef}
            style={{
                position: 'absolute',
                left: x,
                top: y,
                width: DESK_W,
                height: DESK_H,
                ...style
            }}
            onMouseDown={handleMouseDown}
            {...listeners}
            {...attributes}
            aria-label={`${num}번 책상`}
            className="select-none"
        >
            <div className={cn('desk-mini', isSelected && 'is-sel', isDragging && 'is-lifted')}>
                <span className="desk-floor" aria-hidden="true" />
                <span className="desk-leg desk-leg-l" aria-hidden="true" />
                <span className="desk-leg desk-leg-r" aria-hidden="true" />
                <span className="desk-edge" aria-hidden="true" />
                <div className="desk-top">
                    <span className="text-[26px] font-extrabold leading-none tracking-tight" style={{ color: 'var(--desk-ink)' }}>{num}</span>
                </div>
            </div>
        </div>
    );
}

export default function LayoutPage() {
    const { seats, setSeats, resetLayout, studentCount, podiumPosition } = useStore();
    const [selectedIds, setSelectedIds] = useState(new Set());
    const [selectionBox, setSelectionBox] = useState(null);
    const navigate = useNavigate();
    const canvasRef = useRef(null);
    const stageRef = useRef(null);

    useEffect(() => {
        if (seats.length === 0) resetLayout(studentCount || 30);
    }, [seats, resetLayout, studentCount]);

    const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

    // --- Templates Logic ---
    const applyTemplate = (type) => {
        const newSeats = [];
        const startX = 60;
        const startY = 120;
        const dW = 105;
        let count = 1;
        const maxCount = studentCount || 30;

        const addSeat = (x, y) => {
            if (count <= maxCount) {
                newSeats.push({ id: `seat-${count}`, num: count++, x, y });
                return true;
            }
            return false;
        };

        if (type === '3-col-pair') { // 3분단용 (짝궁 포함)
            const rows = Math.ceil(maxCount / 6);
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < 6; c++) {
                    const blockGap = Math.floor(c / 2) * 60;
                    if (!addSeat(startX + c * dW + blockGap, startY + r * 110)) break;
                }
            }
        } else if (type === '4-col-pair') { // 4분단용 (짝궁 포함)
            const rows = Math.ceil(maxCount / 8);
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < 8; c++) {
                    const blockGap = Math.floor(c / 2) * 45;
                    if (!addSeat(startX + c * dW + blockGap, startY + r * 110)) break;
                }
            }
        } else if (type === '5-col-single') { // 5분단용 (개별)
            const rows = Math.ceil(maxCount / 5);
            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < 5; c++) {
                    if (!addSeat(startX + c * 180, startY + r * 110)) break;
                }
            }
        } else if (type === 'team-4-col') { // 모둠용 (4분단)
            const teamW = 210;
            const teamH = 170;
            const teamsAcross = 4;
            const teamsNeeded = Math.ceil(maxCount / 4);
            const teamRows = Math.ceil(teamsNeeded / teamsAcross);

            for (let r = 0; r < teamRows; r++) {
                for (let c = 0; c < teamsAcross; c++) {
                    const tx = startX + c * (teamW + 60);
                    const ty = startY + r * (teamH + 60);
                    // 4 seats in a cluster
                    addSeat(tx, ty);
                    addSeat(tx + 105, ty);
                    addSeat(tx, ty + 85);
                    addSeat(tx + 105, ty + 85);
                }
            }
        } else if (type === 'team-3-col') { // 모둠용 (3분단)
            const teamW = 210;
            const teamH = 170;
            const teamsAcross = 3;
            const teamsNeeded = Math.ceil(maxCount / 4);
            const teamRows = Math.ceil(teamsNeeded / teamsAcross);

            for (let r = 0; r < teamRows; r++) {
                for (let c = 0; c < teamsAcross; c++) {
                    const tx = startX + 150 + c * (teamW + 100);
                    const ty = startY + r * (teamH + 40);
                    addSeat(tx, ty);
                    addSeat(tx + 105, ty);
                    addSeat(tx, ty + 85);
                    addSeat(tx + 105, ty + 85);
                }
            }
        }

        setSeats(newSeats);
        setSelectedIds(new Set());
    };

    const templates = [
        { id: '3-col-pair', name: '3분단 (짝 포함)', desc: `현재 ${studentCount}명 기준 자동 배치` },
        { id: '4-col-pair', name: '4분단 (짝 포함)', desc: `현재 ${studentCount}명 기준 자동 배치` },
        { id: '5-col-single', name: '5분단 (개별)', desc: `일렬로 ${studentCount}석 배치` },
        { id: 'team-4-col', name: '모둠 (4분단)', desc: '4인 1팀 클러스터 배치' },
        { id: 'team-3-col', name: '모둠 (3분단)', desc: '4인 1팀 클러스터 배치' },
    ];

    // --- Selection & Drag Logic ---
    // 좌표는 좌석이 놓인 안쪽 영역(stageRef) 기준으로 잡는다. 스크롤해도 영역과 함께 움직이므로 스크롤 값을 더하지 않는다.
    const toStage = (e) => {
        const rect = stageRef.current.getBoundingClientRect();
        return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const handleCanvasMouseDown = (e) => {
        if (!canvasRef.current || !canvasRef.current.contains(e.target)) return;
        const { x, y } = toStage(e);
        setSelectionBox({ startX: x, startY: y, endX: x, endY: y });
        if (!e.shiftKey) setSelectedIds(new Set());
    };

    const handleCanvasMouseMove = (e) => {
        if (!selectionBox) return;
        const { x: endX, y: endY } = toStage(e);
        setSelectionBox(prev => ({ ...prev, endX, endY }));
        const box = { l: Math.min(selectionBox.startX, endX), r: Math.max(selectionBox.startX, endX), t: Math.min(selectionBox.startY, endY), b: Math.max(selectionBox.startY, endY) };
        const newSelected = new Set(e.shiftKey ? selectedIds : []);
        seats.forEach(seat => {
            const seatBox = { l: seat.x, r: seat.x + DESK_W, t: seat.y, b: seat.y + DESK_H };
            if (!(seatBox.l > box.r || seatBox.r < box.l || seatBox.t > box.b || seatBox.b < box.t)) newSelected.add(seat.id);
        });
        setSelectedIds(newSelected);
    };

    const handleCanvasMouseUp = () => setSelectionBox(null);
    const handleDeskClick = (id, isToggle) => {
        setSelectedIds(prev => {
            const next = new Set(isToggle ? prev : []);
            if (isToggle && next.has(id)) next.delete(id); else next.add(id);
            return next;
        });
    };

    const handleDragEnd = (event) => {
        const { active, delta } = event;
        const snappedDelta = { x: Math.round(delta.x / 20) * 20, y: Math.round(delta.y / 20) * 20 };
        const targetIds = selectedIds.has(active.id) ? selectedIds : new Set([active.id]);
        setSeats(seats.map(seat => {
            if (targetIds.has(seat.id)) return { ...seat, x: Math.max(0, seat.x + snappedDelta.x), y: Math.max(0, seat.y + snappedDelta.y) };
            return seat;
        }));
    };

    const GRID_SIZE = 20;

    // 교탁은 좌석 묶음의 가운데에 두고, 캔버스 크기는 좌석이 차지하는 범위에 맞춘다(저장 좌표는 그대로).
    const extent = seats.length > 0 ? {
        minX: Math.min(...seats.map((s) => s.x)),
        maxX: Math.max(...seats.map((s) => s.x + DESK_W)),
        maxY: Math.max(...seats.map((s) => s.y + DESK_H)),
    } : { minX: 0, maxX: 640, maxY: 400 };
    const deskCenter = (extent.minX + extent.maxX) / 2;

    return (
        <div className="flex h-screen flex-col overflow-hidden bg-paper font-sans select-none">
            <header className="z-30 flex h-16 shrink-0 items-center justify-between px-6">
                <div className="flex items-center gap-3">
                    <Link to="/" aria-label="메인 화면으로" className="icon-btn -ml-2">
                        <ArrowLeft size={18} strokeWidth={1.5} />
                    </Link>
                    <h1 className="text-[26px] font-extrabold tracking-tight">레이아웃</h1>
                    <span className="text-[14px] font-normal text-ink-3">학생 <RollingNumber value={studentCount} />명 기준</span>
                </div>
                <div className="flex items-center gap-3">
                    <ThemeIconToggle />
                    <button
                        type="button"
                        className="btn btn-primary btn-md"
                        onClick={() => { navigate('/'); toast.success('레이아웃은 자동 저장됩니다'); }}
                    >
                        완료
                    </button>
                </div>
            </header>

            {podiumPosition === 'bottom' && (
                <div role="status" className="band band-info shrink-0">
                    <span>편집 화면은 교탁이 위에 있는 기준이에요. 메인 화면에서는 교탁 아래 시점으로 보여요.</span>
                </div>
            )}

            <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
                <aside className="z-20 flex max-h-[40vh] w-full shrink-0 flex-col overflow-y-auto px-4 py-4 md:max-h-none md:w-[304px]">
                    <section className="panel-section">
                        <h2 className="panel-title">배치 템플릿</h2>
                        <ul className="-mx-4 divide-y-[.5px] divide-line">
                            {templates.map(tmp => (
                                <li key={tmp.id}>
                                    <button
                                        type="button"
                                        onClick={() => applyTemplate(tmp.id)}
                                        className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left transition-colors hover:bg-[var(--fill)] active:bg-[var(--fill-hover)]"
                                    >
                                        <span>
                                            <span className="block text-[15px] font-medium">{tmp.name}</span>
                                            <span className="block text-[13px] text-ink-3">{tmp.desc}</span>
                                        </span>
                                        <ChevronRight size={16} strokeWidth={2} className="shrink-0 text-ink-3" aria-hidden="true" />
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </section>

                    <section className="panel-section">
                        <h2 className="panel-title">선택</h2>
                        <p className="text-[14px]" aria-live="polite">
                            {selectedIds.size > 0 ? `책상 ${selectedIds.size}개 선택됨` : '선택한 책상이 없어요'}
                        </p>
                        <p className="mt-2 text-[12px] leading-relaxed text-ink-3">
                            빈 곳을 끌어 여러 개를 고르고, Shift나 Ctrl을 누르고 눌러 하나씩 더하거나 빼요. 끌면 20px 간격에 맞춰 움직여요.
                        </p>
                    </section>

                    <section className="panel-section">
                        <h2 className="panel-title">초기화</h2>
                        <button type="button" className="btn btn-block" onClick={() => resetLayout(studentCount)}>
                            기본 배치로 되돌리기
                        </button>
                    </section>
                </aside>

                <div
                    ref={canvasRef}
                    onMouseDown={handleCanvasMouseDown}
                    onMouseMove={handleCanvasMouseMove}
                    onMouseUp={handleCanvasMouseUp}
                    onMouseLeave={handleCanvasMouseUp}
                    className="canvas-vignette relative min-w-0 flex-1 cursor-crosshair overflow-auto bg-sunken p-12"
                >
                    <div
                        ref={stageRef}
                        className="relative"
                        style={{ minWidth: extent.maxX + 160, minHeight: extent.maxY + 160 }}
                    >
                        <Podium className="podium-sm" style={{ top: 0, left: deskCenter - 100, width: 200 }} />
                        <DndContext sensors={sensors} onDragEnd={handleDragEnd} modifiers={[createSnapModifier(GRID_SIZE)]}>
                            {seats.map((seat) => (
                                <DraggableDesk key={seat.id} {...seat} isSelected={selectedIds.has(seat.id)} onClick={handleDeskClick} />
                            ))}
                        </DndContext>
                        {selectionBox && (
                            <div
                                className="pointer-events-none absolute z-[100] rounded-[8px] border border-accent"
                                style={{
                                    left: Math.min(selectionBox.startX, selectionBox.endX),
                                    top: Math.min(selectionBox.startY, selectionBox.endY),
                                    width: Math.abs(selectionBox.endX - selectionBox.startX),
                                    height: Math.abs(selectionBox.endY - selectionBox.startY),
                                    background: 'var(--accent-soft)'
                                }}
                            />
                        )}
                    </div>
                </div>
            </div>

            <footer className="z-30 flex h-9 shrink-0 items-center px-6 text-[13px] text-ink-2">
                <span>좌석 <RollingNumber value={seats.length} />석 · 선택 <RollingNumber value={selectedIds.size} />개</span>
            </footer>
        </div>
    );
}
