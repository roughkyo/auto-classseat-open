import React from 'react';

const COPY_URL = 'https://docs.google.com/spreadsheets/d/1-IuFlQmj298CtcRwG8sQZnkTR0pes6bePU_OFdCuuY8/copy';

// 웹판: 통합 스프레드시트를 내 구글 계정으로 복사하는 안내
export function DataSourceCard() {
    const handleCopySheet = (url) => {
        window.open(url, '_blank', 'noopener,noreferrer');
    };

    return (
        <div>
            <h2 className="panel-title">시트 준비</h2>
            <p className="mb-3 text-[14px] leading-relaxed text-ink-2">
                통합 시트를 내 구글 계정으로 복사해 쓰세요. 학생 명렬, hidden 규칙, 결과 보관 탭이 들어 있어요.
            </p>
            <button type="button" onClick={() => handleCopySheet(COPY_URL)} className="btn btn-block">
                통합 스프레드시트 복사
            </button>
        </div>
    );
}
