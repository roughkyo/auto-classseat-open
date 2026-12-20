// 효과음: Pixabay에서 받은 MP3를 앱 안에 넣어 재생한다(인터넷 없는 로컬판에서도 동일).
// 출처·라이선스: src/assets/sounds/README.md
// 쓰는 쪽(MainPage)의 이름은 그대로: countdown / impact / charPop / cheer + 배경음 trailerStart / trailerStop

import countdownUrl from '../../assets/sounds/countdown.mp3';
import impactUrl from '../../assets/sounds/impact.mp3';
import popUrl from '../../assets/sounds/pop.mp3';
import fanfareUrl from '../../assets/sounds/fanfare.mp3';
import trailerUrl from '../../assets/sounds/trailer.mp3';

const VOLUME = {
    countdown: 0.9,
    impact: 1.0,
    pop: 0.8,
    fanfare: 0.95,
    trailer: 0.55, // 배경음: 효과음보다 한 단계 낮게 깐다
};

// 미리 불러 두어 첫 재생이 늦지 않게 한다(브라우저 밖 테스트 환경에서는 건너뜀)
const cache = {};
function base(url) {
    if (typeof Audio === 'undefined') return null;
    if (!cache[url]) {
        const a = new Audio(url);
        a.preload = 'auto';
        cache[url] = a;
    }
    return cache[url];
}

// 같은 소리가 겹쳐 울릴 수 있도록 복제본을 재생한다
function play(url, volume) {
    try {
        const src = base(url);
        if (!src) return null;
        const a = src.cloneNode(true);
        a.volume = Math.max(0, Math.min(1, volume));
        const p = a.play();
        if (p && typeof p.catch === 'function') p.catch((e) => console.warn('[sfx] 재생 실패:', e?.message || e));
        return a;
    } catch (e) {
        console.warn('[sfx] 재생 실패:', e?.message || e);
        return null;
    }
}

/** 카운트다운: 파일 하나에 3·2·1이 들어 있어 첫 숫자(3)에서만 재생한다 */
export const countdown = (n) => { if (n === 3) play(countdownUrl, VOLUME.countdown); };
/** 배치 확정 '쾅' */
export const impact = () => { play(impactUrl, VOLUME.impact); };
/** 캐릭터 등장 '뿅' (i: 0·1·2번째 캐릭터, 조금씩 작게) */
export const charPop = (i = 0) => { play(popUrl, VOLUME.pop - i * 0.08); };
/** 축하 팡파레 */
export const cheer = () => { play(fanfareUrl, VOLUME.fanfare); };

// ---- 배경음(영화 트레일러): 추첨 시작 때 깔고, 연출이 끝나면 서서히 줄인다 ----
let trailer = null;
let trailerId = 0; // 몇 번째 추첨의 배경음인지(늦게 도착한 '끄기'가 새 배경음을 끄지 않게)
let fadeTimer = null;

function clearFade() {
    if (fadeTimer) { clearInterval(fadeTimer); fadeTimer = null; }
}

/** 배경음을 처음부터 깔고, 이번 배경음의 번호를 돌려준다 */
export function trailerStart() {
    trailerStop(0); // 이전 추첨의 배경음이 남아 있으면 바로 끈다
    trailer = play(trailerUrl, VOLUME.trailer);
    trailerId += 1;
    return trailerId;
}

/** id번 배경음이 아직 울리고 있을 때만 서서히 끈다(그 사이 새 추첨이 시작됐으면 아무것도 안 함) */
export function trailerFadeOut(id, fadeMs = 2000) {
    if (id !== trailerId) return;
    trailerStop(fadeMs);
}

/** fadeMs 동안 소리를 줄인 뒤 멈춘다(0이면 즉시) */
export function trailerStop(fadeMs = 1500) {
    clearFade();
    const a = trailer;
    trailer = null;
    if (!a) return;
    if (fadeMs <= 0) { a.pause(); return; }
    const steps = 20;
    const start = a.volume;
    let k = 0;
    fadeTimer = setInterval(() => {
        k += 1;
        a.volume = Math.max(0, start * (1 - k / steps));
        if (k >= steps) { clearFade(); a.pause(); }
    }, fadeMs / steps);
}
