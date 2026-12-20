import React from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Lock, User, EyeOff } from 'lucide-react';
import { cn } from '../../lib/utils';
import { motion as Motion, AnimatePresence } from 'framer-motion';

export function SeatCard({
    id, student, seatNumber, isFixed, onToggleFix,
    isSelected, designation, onClick, isCovered, onReveal
}) {
    const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
        id,
        disabled: false
    });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        zIndex: isDragging ? 50 : (isSelected ? 40 : 'auto'),
    };

    const handleContainerClick = () => {
        if (isCovered && student) {
            onReveal?.(id);
        } else {
            onClick?.(id);
        }
    };

    const handleKeyDown = (e) => {
        if (e.target !== e.currentTarget) return; // 안쪽 고정 버튼의 키 입력은 무시
        if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleContainerClick();
        }
    };

    const ariaLabel = isCovered && student
        ? `${seatNumber}번 좌석 (가려짐, 눌러서 공개)`
        : `${seatNumber}번 좌석 ${student ? student.name : '빈 좌석'}`;

    return (
        <Motion.div
            ref={setNodeRef}
            style={style}
            onClick={handleContainerClick}
            className={cn(
                "relative w-full h-full rounded-xl border-2 transition-all duration-300 cursor-pointer flex flex-col items-center justify-center p-1",
                // Base Styles
                student ? "bg-[#f0fdf4]" : "bg-gray-50 border-dashed border-gray-300",
                // Gender-based Border Colors
                student?.gender === '남' && "border-blue-400",
                student?.gender === '여' && "border-pink-400",
                !student && designation === '남' && "border-blue-200 border-solid",
                !student && designation === '여' && "border-pink-200 border-solid",
                // Selection Style (Priority)
                isSelected && "border-black ring-2 ring-black shadow-xl z-50",
                // Drag & Cover
                isDragging && "opacity-50 scale-105 z-50",
                isCovered && student && "bg-gray-800 border-gray-700"
            )}

            {...(student && !isCovered ? { ...attributes, ...listeners } : {})}
            role="button"
            tabIndex={0}
            aria-label={ariaLabel}
            aria-pressed={!!isSelected}
            onKeyDown={handleKeyDown}
        >
            <AnimatePresence mode="wait">
                {isCovered && student ? (
                    <Motion.div
                        key="covered"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="flex flex-col items-center justify-center text-gray-500"
                    >
                        <EyeOff size={20} />
                        <span className="text-[8px] font-bold mt-1">CLICK</span>
                    </Motion.div>
                ) : (
                    <Motion.div
                        key="uncovered"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="w-full h-full flex flex-col items-center justify-center relative"
                    >
                        {/* Header: Student Num & Fix Button */}
                        <div className="absolute top-1 inset-x-2 flex justify-between items-center z-20">
                            <span className={cn("text-[9px] font-bold", student ? "text-gray-400" : "text-gray-300")}>
                                {seatNumber}
                            </span>
                            {student && (
                                <button
                                    type="button"
                                    aria-label={isFixed ? `${seatNumber}번 좌석 고정 해제` : `${seatNumber}번 좌석 고정`}
                                    onClick={(e) => { e.stopPropagation(); onToggleFix?.(id); }}
                                    className={cn(
                                        "p-0.5 rounded transition-all",
                                        isFixed ? "bg-red-500 text-white" : "bg-gray-200 text-gray-400 hover:bg-gray-300"
                                    )}
                                >
                                    <Lock size={10} />
                                </button>
                            )}
                        </div>

                        {/* Designation Label (M / F) */}
                        {designation && (
                            <div className={cn(
                                "absolute bottom-1 right-1.5 text-[9px] font-black",
                                designation === '남' ? "text-blue-500" : "text-pink-500"
                            )}>
                                {designation === '남' ? 'M' : 'F'}
                            </div>
                        )}

                        {/* Content */}
                        {student ? (
                            <div className="flex flex-col items-center relative">
                                {student.details && (
                                    <div className="absolute -top-1 -right-3 w-3.5 h-3.5 bg-yellow-400 text-white rounded-full flex items-center justify-center text-[9px] font-black shadow-sm">
                                        !
                                    </div>
                                )}
                                <div className="text-xl mb-0.5">{student.gender === '남' ? '👨' : '👩'}</div>
                                <div className="text-xs font-bold text-gray-800">{student.name}</div>
                                {isFixed && <div className="text-[8px] font-bold text-red-500 leading-none">고정</div>}
                            </div>
                        ) : (
                            <div className="text-gray-300 flex flex-col items-center">
                                <User size={18} className="opacity-50" />
                                <span className="text-[8px]">비어있음</span>
                            </div>
                        )}
                    </Motion.div>
                )}
            </AnimatePresence>
        </Motion.div>
    );
}
