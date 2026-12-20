import React from 'react';
import { FileSpreadsheet, CheckCircle2 } from 'lucide-react';
import { STUDENT_FILE_NAME } from './excelApi';

// 로컬판: 학생 명단이 들어 있는 엑셀 파일 안내 카드
export function DataSourceCard() {
    return (
        <section className="bg-gradient-to-br from-emerald-50 to-teal-50 p-5 rounded-[2rem] border-2 border-emerald-100/60 shadow-sm">
            <h3 className="text-[10px] font-black text-emerald-500 uppercase mb-4 flex items-center gap-2 tracking-[0.2em] px-1">
                <FileSpreadsheet size={12} /> Excel File
            </h3>
            <div className="space-y-3">
                <div className="bg-white border-2 border-emerald-200 rounded-2xl px-4 py-3 text-xs font-black text-emerald-800 break-all">
                    {STUDENT_FILE_NAME}
                </div>
                <p className="text-[11px] text-gray-500 font-bold px-1 leading-relaxed">
                    학생은 자리배치_실행.bat와 같은 폴더의 {STUDENT_FILE_NAME}에서 고쳐요.
                    고친 뒤에는 아래 <strong className="text-emerald-700">시트 다시 불러오기</strong>를 눌러 주세요.
                </p>
                <div className="flex items-center gap-2 px-1 text-[9px] text-emerald-500 font-bold">
                    <CheckCircle2 size={10} /> 학생명렬 + hidden 탭 · 기록은 자리배치_기록.xlsx
                </div>
            </div>
        </section>
    );
}
