// 교탁 위치에 따른 '화면 표시 좌표' 변환(순수 함수).
// 저장된 좌석 좌표(x, y)·번호·배치는 절대 바꾸지 않고, 화면에 그리는 위치만 계산한다.
//
// podiumTop    : 교탁이 맨 위. 저장 좌표 그대로(변환 없음).
// podiumBottom : 교탁이 맨 아래. 선생님이 교탁 쪽에서 학생을 바라보는 시점이므로
//                좌우와 위아래가 모두 뒤집히는 180° 회전(점대칭)이다.
//                좌석 박스(좌상단 기준) 수식: x' = minX + maxX - x - w,  y' = minY + maxY - y - h
//                (minX·maxX는 좌석 박스의 왼쪽 끝/오른쪽 끝, minY·maxY는 위쪽 끝/아래쪽 끝)

export const PODIUM_TOP = 'top';
export const PODIUM_BOTTOM = 'bottom';

// 저장값·외부 입력을 안전하게 'top' | 'bottom' 으로 맞춘다(그 외 값은 'top').
export function normalizePodiumPosition(value) {
    return value === PODIUM_BOTTOM ? PODIUM_BOTTOM : PODIUM_TOP;
}

const num = (v) => (Number.isFinite(v) ? v : 0);

// 좌석 박스 전체의 경계. 좌석이 없으면 null.
export function getSeatBounds(seats, seatSize) {
    if (!Array.isArray(seats) || seats.length === 0) return null;
    const w = num(seatSize?.w);
    const h = num(seatSize?.h);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const s of seats) {
        const x = num(s?.x);
        const y = num(s?.y);
        if (x < minX) minX = x;
        if (x + w > maxX) maxX = x + w;
        if (y < minY) minY = y;
        if (y + h > maxY) maxY = y + h;
    }
    return { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY };
}

// 좌석 한 칸의 화면 표시 좌상단 좌표. mode가 'bottom'이 아니면 저장 좌표 그대로.
export function toViewPosition(seat, bounds, mode, seatSize) {
    const x = num(seat?.x);
    const y = num(seat?.y);
    if (normalizePodiumPosition(mode) !== PODIUM_BOTTOM || !bounds) return { x, y };
    return {
        x: bounds.minX + bounds.maxX - x - num(seatSize?.w),
        y: bounds.minY + bounds.maxY - y - num(seatSize?.h),
    };
}

// 무대(stage) 크기와 좌석·교탁의 배치 기준값.
// 좌석 표시 좌표 (vx, vy)는 left = vx + offX, top = vy + offY 로 그린다.
// 교탁 위: 교탁 → 틈 → 좌석.  교탁 아래: 좌석 → 틈 → 교탁.  (전체 높이는 같다)
export function computeStageLayout(seats, seatSize, mode, c) {
    const bounds = getSeatBounds(seats, seatSize);
    if (!bounds) return { w: 640, h: 360, offX: 0, offY: 0, podiumTop: c.topPad, bounds: null };
    const w = Math.max(bounds.width + c.stagePad * 2, 480);
    const h = c.topPad + c.deskH + c.deskGap + bounds.height + c.stagePad;
    const bottom = normalizePodiumPosition(mode) === PODIUM_BOTTOM;
    const seatsTop = bottom ? c.topPad : c.topPad + c.deskH + c.deskGap;
    return {
        w,
        h,
        offX: (w - bounds.width) / 2 - bounds.minX,
        offY: seatsTop - bounds.minY,
        podiumTop: bottom ? c.topPad + bounds.height + c.deskGap : c.topPad,
        bounds,
    };
}
