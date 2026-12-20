import { useCallback } from 'react';
import { solveArrangement as solve } from '../lib/seatSolver';

// 배치 알고리즘은 lib/seatSolver.js에 있다. 이 훅은 컴포넌트에서 쓰기 위한 얇은 래퍼다.
export function useSeatLogic() {
    const solveArrangement = useCallback((input) => solve(input), []);
    return { solveArrangement };
}
