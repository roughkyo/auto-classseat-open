// 로컬판(엑셀 + 로컬 서버) 플랫폼 모듈

// 주소창의 접속 키(?t=...)를 지운다. 세션 쿠키는 서버가 이미 심었고, 화면 캡처에 키가 보이지 않게 한다. 해시 경로는 그대로 둔다.
function stripAccessKey() {
    if (typeof window === 'undefined') return;
    try {
        const url = new URL(window.location.href);
        if (!url.searchParams.has('t')) return;
        url.searchParams.delete('t');
        window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    } catch {
        // 주소 정리에 실패해도 앱은 그대로 쓸 수 있다.
    }
}
stripAccessKey();

export { api, ApiError } from './excelApi.js';
export { SettingsModal } from './LocalSettingsModal.jsx';
export { DataSourceCard } from './LocalDataSourceCard.jsx';
export const PLATFORM = 'local';
