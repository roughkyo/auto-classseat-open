// 교탁: 차콜색 교사용 사무 책상(상판 + 전면 가림판 + ㅁ자 다리 + 은색 띠 + 배선구).
// 이미지 저장(html2canvas)에서도 깨지지 않도록 그림자·가상요소 대신 요소를 겹쳐 그린다.
export default function Podium({ className = '', style }) {
    return (
        <div className={`podium ${className}`} style={style} role="img" aria-label="교탁">
            <span className="podium-floor" aria-hidden="true" />
            <span className="podium-leg podium-leg-l" aria-hidden="true"><span className="podium-band" /></span>
            <span className="podium-leg podium-leg-r" aria-hidden="true"><span className="podium-band" /></span>
            <span className="podium-panel" aria-hidden="true">교탁</span>
            <span className="podium-edge" aria-hidden="true" />
            <span className="podium-top" aria-hidden="true">
                <span className="podium-grommet podium-grommet-l" />
                <span className="podium-grommet podium-grommet-r" />
            </span>
        </div>
    );
}
