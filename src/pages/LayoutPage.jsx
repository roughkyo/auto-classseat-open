import React, { useState, useEffect, useRef } from 'react';
import {
    DndContext,
    useSensor,
    useSensors,
    PointerSensor,
    useDraggable
} from '@dnd-kit/core';
import { createSnapModifier } from '@dnd-kit/modifiers';
import { Link, useNavigate } from 'react-router-dom';
import { Check, ArrowLeft, RotateCcw, BoxSelect, MousePointer2, LayoutTemplate, ChevronDown } from 'lucide-react';
import { useStore } from '../store';
import { cn } from '../lib/utils';
import { toast } from '../lib/toastStore';

function DraggableDesk({ id, num, x, y, isSelected, onClick }) {
    const { attributes, listeners, setNodeRef, transform } = useDraggable({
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
                ...style
            }}
            onMouseDown={handleMouseDown}
            {...listeners}
            {...attributes}
            className={cn(
                "w-[100px] h-[80px] rounded-xl flex flex-col items-center justify-center cursor-move transition-all select-none",
                isSelected
                    ? "bg-indigo-600 border-4 border-indigo-300 text-white shadow-xl scale-105"
                    : "bg-white border-2 border-gray-200 text-gray-800 shadow-sm hover:border-gray-300"
            )}
        >
            <span className="text-[10px] font-bold opacity-50 mb-0.5">{id}</span>
            <span className="text-2xl font-black">{num}</span>
        </div>
    );
}

export default function LayoutPage() {
    const { seats, setSeats, resetLayout, studentCount } = useStore();
    const [selectedIds, setSelectedIds] = useState(new Set());
    const [selectionBox, setSelectionBox] = useState(null);
    const [showTemplates, setShowTemplates] = useState(false);
    const navigate = useNavigate();
    const canvasRef = useRef(null);
    const templateRef = useRef(null);

    useEffect(() => {
        if (seats.length === 0) resetLayout(studentCount || 30);
    }, [seats, resetLayout, studentCount]);

    // Close template menu when clicking outside
    useEffect(() => {
        const handleClickOutside = (event) => {
            if (templateRef.current && !templateRef.current.contains(event.target)) {
                setShowTemplates(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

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
        setShowTemplates(false);
    };

    const templates = [
        { id: '3-col-pair', name: '3분단용 (짝궁 포함)', desc: `현재 ${studentCount}명 기준 자동 배치` },
        { id: '4-col-pair', name: '4분단용 (짝궁 포함)', desc: `현재 ${studentCount}명 기준 자동 배치` },
        { id: '5-col-single', name: '5분단용 (개별)', desc: `일렬로 ${studentCount}석 배치` },
        { id: 'team-4-col', name: '모둠용 (4분단)', desc: '4인 1팀 클러스터 배치' },
        { id: 'team-3-col', name: '모둠용 (3분단)', desc: '4인 1팀 클러스터 배치' },
    ];

    // --- Selection & Drag Logic ---
    const handleCanvasMouseDown = (e) => {
        if (e.target !== canvasRef.current && !canvasRef.current.contains(e.target)) return;
        const rect = canvasRef.current.getBoundingClientRect();
        const startX = e.clientX - rect.left + canvasRef.current.scrollLeft;
        const startY = e.clientY - rect.top + canvasRef.current.scrollTop;
        setSelectionBox({ startX, startY, endX: startX, endY: startY });
        if (!e.shiftKey) setSelectedIds(new Set());
    };

    const handleCanvasMouseMove = (e) => {
        if (!selectionBox) return;
        const rect = canvasRef.current.getBoundingClientRect();
        const endX = e.clientX - rect.left + canvasRef.current.scrollLeft;
        const endY = e.clientY - rect.top + canvasRef.current.scrollTop;
        setSelectionBox(prev => ({ ...prev, endX, endY }));
        const box = { l: Math.min(selectionBox.startX, endX), r: Math.max(selectionBox.startX, endX), t: Math.min(selectionBox.startY, endY), b: Math.max(selectionBox.startY, endY) };
        const newSelected = new Set(e.shiftKey ? selectedIds : []);
        seats.forEach(seat => {
            const seatBox = { l: seat.x, r: seat.x + 100, t: seat.y, b: seat.y + 80 };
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

    return (
        <div className="h-screen flex flex-col bg-[#f8fafc] overflow-hidden select-none">
            {/* Header */}
            <header className="h-16 bg-white border-b flex items-center justify-between px-6 shadow-sm z-30">
                <div className="flex items-center gap-4">
                    <Link to="/" className="p-2 hover:bg-gray-100 rounded-xl transition-all">
                        <ArrowLeft className="text-gray-600" />
                    </Link>
                    <div>
                        <h1 className="text-lg font-black text-gray-800 flex items-center gap-2">
                            <BoxSelect size={20} className="text-indigo-600" /> 책상 배치 마스터
                        </h1>
                        <p className="text-[10px] text-gray-400 font-bold">학생 수: {studentCount}명 기준</p>
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    <div className="relative" ref={templateRef}>
                        <button
                            onClick={() => setShowTemplates(!showTemplates)}
                            className="px-4 py-2.5 bg-white border-2 border-indigo-100 hover:border-indigo-300 rounded-xl flex items-center gap-2 text-sm font-bold text-indigo-700 transition-all shadow-sm"
                        >
                            <LayoutTemplate size={18} />
                            배정 템플릿 선택
                            <ChevronDown size={14} className={cn("transition-transform", showTemplates && "rotate-180")} />
                        </button>
                        {showTemplates && (
                            <div className="absolute top-full mt-2 left-0 w-64 bg-white rounded-2xl shadow-2xl border border-gray-100 py-2 z-[100]">
                                {templates.map(tmp => (
                                    <button
                                        key={tmp.id}
                                        onClick={() => applyTemplate(tmp.id)}
                                        className="w-full px-4 py-3 text-left hover:bg-indigo-50 transition-colors group"
                                    >
                                        <div className="text-sm font-black text-gray-800 group-hover:text-indigo-700">{tmp.name}</div>
                                        <div className="text-[10px] text-gray-400 font-medium">{tmp.desc}</div>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="flex bg-gray-100 p-1 rounded-xl mx-2">
                        <div className="px-3 py-1.5 bg-white shadow-sm rounded-lg text-xs font-black text-indigo-600 flex items-center gap-2 cursor-default">
                            <MousePointer2 size={14} /> {selectedIds.size}개 선택됨
                        </div>
                    </div>
                    <button
                        className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-black shadow-lg shadow-indigo-100 transition-all active:scale-95 flex items-center gap-2"
                        onClick={() => { navigate('/'); toast.success('레이아웃은 자동 저장됩니다'); }}
                    >
                        <Check size={18} /> 완료
                    </button>
                </div>
            </header>

            {/* Canvas */}
            <div
                ref={canvasRef}
                onMouseDown={handleCanvasMouseDown}
                onMouseMove={handleCanvasMouseMove}
                onMouseUp={handleCanvasMouseUp}
                onMouseLeave={handleCanvasMouseUp}
                className="flex-1 relative overflow-auto cursor-crosshair active:cursor-grabbing p-20"
                style={{
                    backgroundImage: `radial-gradient(#cbd5e1 1.5px, transparent 1.5px)`,
                    backgroundSize: `${GRID_SIZE}px ${GRID_SIZE}px`,
                    backgroundColor: '#f1f5f9'
                }}
            >
                <div className="min-w-[1600px] min-h-[1000px] relative">
                    <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[240px] h-[60px] bg-slate-800 text-white rounded-b-3xl flex items-center justify-center shadow-2xl z-0 border-b-4 border-slate-700">
                        <span className="font-black tracking-[0.5em] text-xs opacity-50">TEACHER</span>
                    </div>
                    <DndContext sensors={sensors} onDragEnd={handleDragEnd} modifiers={[createSnapModifier(GRID_SIZE)]}>
                        {seats.map((seat) => (
                            <DraggableDesk key={seat.id} {...seat} isSelected={selectedIds.has(seat.id)} onClick={handleDeskClick} />
                        ))}
                    </DndContext>
                    {selectionBox && (
                        <div
                            className="absolute border-2 border-indigo-500 bg-indigo-500/10 z-[100] pointer-events-none rounded"
                            style={{
                                left: Math.min(selectionBox.startX, selectionBox.endX),
                                top: Math.min(selectionBox.startY, selectionBox.endY),
                                width: Math.abs(selectionBox.endX - selectionBox.startX),
                                height: Math.abs(selectionBox.endY - selectionBox.startY)
                            }}
                        />
                    )}
                </div>
            </div>

            <footer className="h-10 bg-white border-t flex items-center justify-center gap-8 text-[11px] font-bold text-gray-400">
                <div className="flex items-center gap-2 font-black text-indigo-500">학생 수: {studentCount}명 | 인원수에 맞춰 템플릿이 자동 조정됩니다.</div>
                <button type="button" className="flex items-center gap-2 opacity-60 underline hover:opacity-100" onClick={() => resetLayout(studentCount)}>초기화</button>
            </footer>
        </div>
    );
}
