import React from 'react';
import { STUDENT_FILE_NAME } from './excelApi';

// 로컬판: 학생 명단이 들어 있는 엑셀 파일 안내
export function DataSourceCard() {
    return (
        <div>
            <h2 className="panel-title">엑셀 파일</h2>
            <div className="mb-3 break-all rounded-[12px] bg-[var(--fill)] px-3 py-2.5 text-[14px] font-semibold">
                {STUDENT_FILE_NAME}
            </div>
            <p className="text-[14px] leading-relaxed text-ink-2">
                학생은 자리배치_실행.bat와 같은 폴더의 {STUDENT_FILE_NAME}에서 고쳐요.
                고친 뒤에는 위의 <strong className="font-semibold text-ink">시트 다시 불러오기</strong>를 눌러 주세요.
            </p>
            <p className="mt-2 text-[12px] text-ink-3">학생명렬 + hidden 탭 · 기록은 자리배치_기록.xlsx</p>
        </div>
    );
}
