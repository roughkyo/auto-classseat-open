import React from 'react';
import { Copy, ExternalLink, CheckCircle2 } from 'lucide-react';

const COPY_URL = 'https://docs.google.com/spreadsheets/d/1-IuFlQmj298CtcRwG8sQZnkTR0pes6bePU_OFdCuuY8/copy';

// 웹판: 통합 스프레드시트를 내 구글 계정으로 복사하는 안내 카드
export function DataSourceCard() {
    const handleCopySheet = (url) => {
        window.open(url, '_blank', 'noopener,noreferrer');
    };

    return (
        <section className="bg-gradient-to-br from-indigo-50 to-blue-50 p-5 rounded-[2rem] border-2 border-indigo-100/50 shadow-sm">
            <h3 className="text-[10px] font-black text-indigo-400 uppercase mb-4 flex items-center gap-2 tracking-[0.2em] px-1">
                <Copy size={12} /> Spreadsheet Setup
            </h3>
            <div className="space-y-3">
                <p className="text-[11px] text-gray-500 font-bold px-1 leading-relaxed">
                    아래 버튼을 눌러 통합 시트를 본인 계정으로 복사하세요.
                </p>
                <button
                    onClick={() => handleCopySheet(COPY_URL)}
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
    );
}
