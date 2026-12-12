import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Moon, Pause, Play, RotateCcw, Sun, Timer } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playFlagSound, playRevealSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { SelectDropdown, type SelectOption } from '../ui/SelectDropdown';
import { GameEndModal } from './GameEndModal';
import { formatTimeShort } from './MinesweeperGame';

interface TangoGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

type TangoSize = '6' | '8' | '10';
// 0 = empty, 1 = Sun, 2 = Moon
type TangoVal = 0 | 1 | 2;
type EdgeClue = '=' | 'x' | null;

interface TangoPuzzle {
  n: number;
  givens: TangoVal[][];
  hClues: EdgeClue[][]; // n x (n - 1)
  vClues: EdgeClue[][]; // (n - 1) x n
}

interface TangoSession {
  size: TangoSize;
  puzzle: TangoPuzzle;
  board: TangoVal[][];
  elapsedMs: number;
  solved: boolean;
  paused: boolean;
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function generateFullTangoBoard(n: number): TangoVal[][] {
  const grid: TangoVal[][] = Array.from({ length: n }, () => Array<TangoVal>(n).fill(0));
  const half = n / 2;
  const rowCount1 = Array(n).fill(0);
  const rowCount2 = Array(n).fill(0);
  const colCount1 = Array(n).fill(0);
  const colCount2 = Array(n).fill(0);

  const canPlace = (r: number, c: number, val: 1 | 2): boolean => {
    if (val === 1) {
      if (rowCount1[r] >= half || colCount1[c] >= half) return false;
    } else {
      if (rowCount2[r] >= half || colCount2[c] >= half) return false;
    }
    if (c >= 2 && grid[r][c - 1] === val && grid[r][c - 2] === val) return false;
    if (r >= 2 && grid[r - 1][c] === val && grid[r - 2][c] === val) return false;
    return true;
  };

  let steps = 0;
  const backtrack = (idx: number): boolean => {
    if (idx === n * n) return true;
    if (steps++ > 30000) return false;
    const r = Math.floor(idx / n);
    const c = idx % n;
    const order: Array<1 | 2> = Math.random() < 0.5 ? [1, 2] : [2, 1];
    for (const val of order) {
      if (!canPlace(r, c, val)) continue;
      grid[r][c] = val;
      if (val === 1) {
        rowCount1[r]++;
        colCount1[c]++;
      } else {
        rowCount2[r]++;
        colCount2[c]++;
      }
      if (backtrack(idx + 1)) return true;
      grid[r][c] = 0;
      if (val === 1) {
        rowCount1[r]--;
        colCount1[c]--;
      } else {
        rowCount2[r]--;
        colCount2[c]--;
      }
    }
    return false;
  };

  if (backtrack(0)) return grid;

  // Deterministic valid fallback pattern if backtracking budget exceeded
  return Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (_, c) => (((r + c) % 2) + 1) as 1 | 2)
  );
}

function propagateTango(puzzle: TangoPuzzle, st: TangoVal[][]): boolean {
  const { n, hClues, vClues } = puzzle;
  const half = n / 2;
  let changed = true;

  while (changed) {
    changed = false;

    // 1. Edge clues (= and x)
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n - 1; c++) {
        const clue = hClues[r][c];
        if (!clue) continue;
        const a = st[r][c];
        const b = st[r][c + 1];
        if (a !== 0 && b !== 0) {
          if (clue === '=' && a !== b) return false;
          if (clue === 'x' && a === b) return false;
        } else if (a !== 0 && b === 0) {
          st[r][c + 1] = clue === '=' ? a : a === 1 ? 2 : 1;
          changed = true;
        } else if (b !== 0 && a === 0) {
          st[r][c] = clue === '=' ? b : b === 1 ? 2 : 1;
          changed = true;
        }
      }
    }

    for (let r = 0; r < n - 1; r++) {
      for (let c = 0; c < n; c++) {
        const clue = vClues[r][c];
        if (!clue) continue;
        const a = st[r][c];
        const b = st[r + 1][c];
        if (a !== 0 && b !== 0) {
          if (clue === '=' && a !== b) return false;
          if (clue === 'x' && a === b) return false;
        } else if (a !== 0 && b === 0) {
          st[r + 1][c] = clue === '=' ? a : a === 1 ? 2 : 1;
          changed = true;
        } else if (b !== 0 && a === 0) {
          st[r][c] = clue === '=' ? b : b === 1 ? 2 : 1;
          changed = true;
        }
      }
    }

    // 2. Row rules: no 3-in-a-row, sandwich, balance, and (= / x) pair balance
    for (let r = 0; r < n; r++) {
      let c1 = 0;
      let c2 = 0;
      for (let c = 0; c < n; c++) {
        if (st[r][c] === 1) c1++;
        else if (st[r][c] === 2) c2++;

        if (c <= n - 3) {
          const x = st[r][c];
          const y = st[r][c + 1];
          const z = st[r][c + 2];
          if (x !== 0 && x === y && y === z) return false;
          if (x !== 0 && x === y && z === 0) {
            st[r][c + 2] = x === 1 ? 2 : 1;
            changed = true;
          } else if (y !== 0 && y === z && x === 0) {
            st[r][c] = y === 1 ? 2 : 1;
            changed = true;
          } else if (x !== 0 && x === z && y === 0) {
            st[r][c + 1] = x === 1 ? 2 : 1;
            changed = true;
          }
        }
      }
      if (c1 > half || c2 > half) return false;

      if (c1 === half) {
        for (let c = 0; c < n; c++) {
          if (st[r][c] === 0) {
            st[r][c] = 2;
            changed = true;
          }
        }
      }
      if (c2 === half) {
        for (let c = 0; c < n; c++) {
          if (st[r][c] === 0) {
            st[r][c] = 1;
            changed = true;
          }
        }
      }

      // Adjacent '=' pair when only 1 of a symbol remains
      for (let c = 0; c < n - 1; c++) {
        if (hClues[r][c] === '=' && st[r][c] === 0 && st[r][c + 1] === 0) {
          if (c1 === half - 1 && c2 === half - 1) return false;
          if (c1 === half - 1) {
            st[r][c] = 2;
            st[r][c + 1] = 2;
            changed = true;
          } else if (c2 === half - 1) {
            st[r][c] = 1;
            st[r][c + 1] = 1;
            changed = true;
          }
        }
      }

      // Disjoint 'x' pairs consume 1 Sun + 1 Moon each
      const inXPair = Array<boolean>(n).fill(false);
      let xPairCount = 0;
      for (let c = 0; c < n - 1; c++) {
        if (
          hClues[r][c] === 'x' &&
          st[r][c] === 0 &&
          st[r][c + 1] === 0 &&
          !inXPair[c] &&
          !inXPair[c + 1]
        ) {
          inXPair[c] = true;
          inXPair[c + 1] = true;
          xPairCount++;
        }
      }
      if (xPairCount > 0) {
        if (c1 + xPairCount > half || c2 + xPairCount > half) return false;
        if (c1 + xPairCount === half) {
          for (let c = 0; c < n; c++) {
            if (st[r][c] === 0 && !inXPair[c]) {
              st[r][c] = 2;
              changed = true;
            }
          }
        }
        if (c2 + xPairCount === half) {
          for (let c = 0; c < n; c++) {
            if (st[r][c] === 0 && !inXPair[c]) {
              st[r][c] = 1;
              changed = true;
            }
          }
        }
      }
    }

    // 3. Column rules: no 3-in-a-row, sandwich, balance, and (= / x) pair balance
    for (let c = 0; c < n; c++) {
      let c1 = 0;
      let c2 = 0;
      for (let r = 0; r < n; r++) {
        if (st[r][c] === 1) c1++;
        else if (st[r][c] === 2) c2++;

        if (r <= n - 3) {
          const x = st[r][c];
          const y = st[r + 1][c];
          const z = st[r + 2][c];
          if (x !== 0 && x === y && y === z) return false;
          if (x !== 0 && x === y && z === 0) {
            st[r + 2][c] = x === 1 ? 2 : 1;
            changed = true;
          } else if (y !== 0 && y === z && x === 0) {
            st[r][c] = y === 1 ? 2 : 1;
            changed = true;
          } else if (x !== 0 && x === z && y === 0) {
            st[r + 1][c] = x === 1 ? 2 : 1;
            changed = true;
          }
        }
      }
      if (c1 > half || c2 > half) return false;

      if (c1 === half) {
        for (let r = 0; r < n; r++) {
          if (st[r][c] === 0) {
            st[r][c] = 2;
            changed = true;
          }
        }
      }
      if (c2 === half) {
        for (let r = 0; r < n; r++) {
          if (st[r][c] === 0) {
            st[r][c] = 1;
            changed = true;
          }
        }
      }

      for (let r = 0; r < n - 1; r++) {
        if (vClues[r][c] === '=' && st[r][c] === 0 && st[r + 1][c] === 0) {
          if (c1 === half - 1 && c2 === half - 1) return false;
          if (c1 === half - 1) {
            st[r][c] = 2;
            st[r + 1][c] = 2;
            changed = true;
          } else if (c2 === half - 1) {
            st[r][c] = 1;
            st[r + 1][c] = 1;
            changed = true;
          }
        }
      }

      const inXPair = Array<boolean>(n).fill(false);
      let xPairCount = 0;
      for (let r = 0; r < n - 1; r++) {
        if (
          vClues[r][c] === 'x' &&
          st[r][c] === 0 &&
          st[r + 1][c] === 0 &&
          !inXPair[r] &&
          !inXPair[r + 1]
        ) {
          inXPair[r] = true;
          inXPair[r + 1] = true;
          xPairCount++;
        }
      }
      if (xPairCount > 0) {
        if (c1 + xPairCount > half || c2 + xPairCount > half) return false;
        if (c1 + xPairCount === half) {
          for (let r = 0; r < n; r++) {
            if (st[r][c] === 0 && !inXPair[r]) {
              st[r][c] = 2;
              changed = true;
            }
          }
        }
        if (c2 + xPairCount === half) {
          for (let r = 0; r < n; r++) {
            if (st[r][c] === 0 && !inXPair[r]) {
              st[r][c] = 1;
              changed = true;
            }
          }
        }
      }
    }
  }
  return true;
}

function solveTangoByLogic(puzzle: TangoPuzzle): boolean {
  const st = puzzle.givens.map((row) => [...row]);
  if (!propagateTango(puzzle, st)) return false;
  for (let r = 0; r < puzzle.n; r++) {
    for (let c = 0; c < puzzle.n; c++) {
      if (st[r][c] === 0) return false;
    }
  }
  return evaluateTango(puzzle, st).solved;
}

function generateTangoPuzzle(n: number): TangoPuzzle {
  const sol = generateFullTangoBoard(n);

  const allH: Array<[number, number]> = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n - 1; c++) allH.push([r, c]);
  }
  const allV: Array<[number, number]> = [];
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n; c++) allV.push([r, c]);
  }

  const hClues: EdgeClue[][] = Array.from({ length: n }, () =>
    Array<EdgeClue>(n - 1).fill(null)
  );
  const vClues: EdgeClue[][] = Array.from({ length: n - 1 }, () =>
    Array<EdgeClue>(n).fill(null)
  );
  const givens: TangoVal[][] = Array.from({ length: n }, () =>
    Array<TangoVal>(n).fill(0)
  );

  // Seed with ~32% edge clues and ~22% cell givens
  const shuffledH = shuffle(allH);
  const shuffledV = shuffle(allV);
  const hSeed = Math.floor(shuffledH.length * 0.32);
  const vSeed = Math.floor(shuffledV.length * 0.32);

  for (let i = 0; i < hSeed; i++) {
    const [r, c] = shuffledH[i];
    hClues[r][c] = sol[r][c] === sol[r][c + 1] ? '=' : 'x';
  }
  for (let i = 0; i < vSeed; i++) {
    const [r, c] = shuffledV[i];
    vClues[r][c] = sol[r][c] === sol[r + 1][c] ? '=' : 'x';
  }

  const allCells = shuffle(
    Array.from({ length: n * n }, (_, i) => [Math.floor(i / n), i % n] as [number, number])
  );
  const givenSeed = Math.floor(allCells.length * 0.22);
  for (let i = 0; i < givenSeed; i++) {
    const [r, c] = allCells[i];
    givens[r][c] = sol[r][c];
  }

  const puzzle: TangoPuzzle = { n, givens, hClues, vClues };

  // Add clues/givens until guaranteed solvable by pure logic (which also ensures uniqueness)
  let hIdx = hSeed;
  let vIdx = vSeed;
  let cIdx = givenSeed;
  while (!solveTangoByLogic(puzzle)) {
    let added = false;
    while (hIdx < shuffledH.length) {
      const [r, c] = shuffledH[hIdx++];
      if (hClues[r][c] === null && givens[r][c] === 0 && givens[r][c + 1] === 0) {
        hClues[r][c] = sol[r][c] === sol[r][c + 1] ? '=' : 'x';
        added = true;
        break;
      }
    }
    if (!added) {
      while (vIdx < shuffledV.length) {
        const [r, c] = shuffledV[vIdx++];
        if (vClues[r][c] === null && givens[r][c] === 0 && givens[r + 1][c] === 0) {
          vClues[r][c] = sol[r][c] === sol[r + 1][c] ? '=' : 'x';
          added = true;
          break;
        }
      }
    }
    if (!added) {
      while (cIdx < allCells.length) {
        const [r, c] = allCells[cIdx++];
        if (givens[r][c] === 0) {
          givens[r][c] = sol[r][c];
          added = true;
          break;
        }
      }
    }
    if (!added) break;
  }

  // Prune redundant cell givens first, then redundant edge clues, preserving pure-logic solvability
  for (const [r, c] of allCells) {
    if (givens[r][c] === 0) continue;
    const prev = givens[r][c];
    givens[r][c] = 0;
    if (!solveTangoByLogic(puzzle)) {
      givens[r][c] = prev;
    }
  }

  for (const [r, c] of shuffledH) {
    if (hClues[r][c] === null) continue;
    const prev = hClues[r][c];
    hClues[r][c] = null;
    if (!solveTangoByLogic(puzzle)) {
      hClues[r][c] = prev;
    }
  }

  for (const [r, c] of shuffledV) {
    if (vClues[r][c] === null) continue;
    const prev = vClues[r][c];
    vClues[r][c] = null;
    if (!solveTangoByLogic(puzzle)) {
      vClues[r][c] = prev;
    }
  }

  return puzzle;
}

function evaluateTango(puzzle: TangoPuzzle, board: TangoVal[][]): {
  cellConflicts: boolean[][];
  hConflicts: boolean[][];
  vConflicts: boolean[][];
  solved: boolean;
} {
  const { n, hClues, vClues } = puzzle;
  const half = n / 2;
  const cellConflicts = Array.from({ length: n }, () => Array(n).fill(false));
  const hConflicts = Array.from({ length: n }, () => Array(n - 1).fill(false));
  const vConflicts = Array.from({ length: n - 1 }, () => Array(n).fill(false));

  let hasConflict = false;
  let allFilled = true;

  // Row checks
  for (let r = 0; r < n; r++) {
    let c1 = 0;
    let c2 = 0;
    for (let c = 0; c < n; c++) {
      const v = board[r][c];
      if (v === 0) allFilled = false;
      else if (v === 1) c1++;
      else c2++;

      if (c <= n - 3 && v !== 0 && board[r][c + 1] === v && board[r][c + 2] === v) {
        cellConflicts[r][c] = true;
        cellConflicts[r][c + 1] = true;
        cellConflicts[r][c + 2] = true;
        hasConflict = true;
      }
    }
    if (c1 > half || c2 > half) {
      hasConflict = true;
      for (let c = 0; c < n; c++) {
        if ((c1 > half && board[r][c] === 1) || (c2 > half && board[r][c] === 2)) {
          cellConflicts[r][c] = true;
        }
      }
    }
  }

  // Column checks
  for (let c = 0; c < n; c++) {
    let c1 = 0;
    let c2 = 0;
    for (let r = 0; r < n; r++) {
      const v = board[r][c];
      if (v === 1) c1++;
      else if (v === 2) c2++;

      if (r <= n - 3 && v !== 0 && board[r + 1][c] === v && board[r + 2][c] === v) {
        cellConflicts[r][c] = true;
        cellConflicts[r + 1][c] = true;
        cellConflicts[r + 2][c] = true;
        hasConflict = true;
      }
    }
    if (c1 > half || c2 > half) {
      hasConflict = true;
      for (let r = 0; r < n; r++) {
        if ((c1 > half && board[r][c] === 1) || (c2 > half && board[r][c] === 2)) {
          cellConflicts[r][c] = true;
        }
      }
    }
  }

  // Edge clues
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n - 1; c++) {
      const clue = hClues[r][c];
      if (!clue) continue;
      const a = board[r][c];
      const b = board[r][c + 1];
      if (a !== 0 && b !== 0) {
        if ((clue === '=' && a !== b) || (clue === 'x' && a === b)) {
          hConflicts[r][c] = true;
          hasConflict = true;
        }
      }
    }
  }

  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n; c++) {
      const clue = vClues[r][c];
      if (!clue) continue;
      const a = board[r][c];
      const b = board[r + 1][c];
      if (a !== 0 && b !== 0) {
        if ((clue === '=' && a !== b) || (clue === 'x' && a === b)) {
          vConflicts[r][c] = true;
          hasConflict = true;
        }
      }
    }
  }

  return {
    cellConflicts,
    hConflicts,
    vConflicts,
    solved: allFilled && !hasConflict,
  };
}

export function TangoGame({ hideStats, fullscreen }: TangoGameProps) {
  const saved = useRef(loadGameSession<TangoSession>('tango')).current;

  const initialSize: TangoSize =
    saved?.size === '6' || saved?.size === '8' || saved?.size === '10'
      ? saved.size
      : '6';
  const initialN = Number(initialSize);

  const [size, setSize] = useState<TangoSize>(initialSize);
  const [puzzle, setPuzzle] = useState<TangoPuzzle>(() =>
    saved?.puzzle?.n === initialN && saved.puzzle.givens?.length === initialN
      ? saved.puzzle
      : generateTangoPuzzle(initialN)
  );
  const [board, setBoard] = useState<TangoVal[][]>(() =>
    saved?.board?.length === initialN
      ? saved.board
      : puzzle.givens.map((row) => [...row])
  );
  const [elapsedMs, setElapsedMs] = useState<number>(saved?.elapsedMs ?? 0);
  const [solved, setSolved] = useState<boolean>(saved?.solved ?? false);
  const [paused, setPaused] = useState<boolean>(
    saved && !saved.solved && saved.elapsedMs > 0 ? true : false
  );
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.solved ?? false);

  const latestRef = useRef<TangoSession>({
    size,
    puzzle,
    board,
    elapsedMs,
    solved,
    paused,
  });
  latestRef.current = { size, puzzle, board, elapsedMs, solved, paused };

  useEffect(() => {
    saveGameSession('tango', latestRef.current);
  }, [size, puzzle, board, elapsedMs, solved, paused]);

  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveGameSession('tango', {
        ...cur,
        paused: !cur.solved && cur.elapsedMs > 0 ? true : cur.paused,
      });
    };
  }, []);

  useEffect(() => {
    if (solved || paused) return;
    const interval = window.setInterval(() => {
      setElapsedMs((prev) => prev + 1000);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [solved, paused]);

  const evaluation = useMemo(() => evaluateTango(puzzle, board), [puzzle, board]);

  const startNewPuzzle = useCallback((nextSize: TangoSize) => {
    const n = Number(nextSize);
    const nextPuzzle = generateTangoPuzzle(n);
    setSize(nextSize);
    setPuzzle(nextPuzzle);
    setBoard(nextPuzzle.givens.map((row) => [...row]));
    setElapsedMs(0);
    setPaused(false);
    setSolved(false);
    setEndModalOpen(false);
  }, []);

  const cycleCell = useCallback(
    (r: number, c: number, reverse = false) => {
      if (solved || paused) return;
      if (puzzle.givens[r][c] !== 0) return;

      const cur = board[r][c];
      const nextVal: TangoVal = reverse
        ? cur === 0
          ? 2
          : cur === 2
            ? 1
            : 0
        : cur === 0
          ? 1
          : cur === 1
            ? 2
            : 0;

      const nextBoard = board.map((row) => [...row]);
      nextBoard[r][c] = nextVal;
      setBoard(nextBoard);

      if (evaluateTango(puzzle, nextBoard).solved) {
        setSolved(true);
        setEndModalOpen(true);
        playWinSound();
      } else if (nextVal === 2) {
        playFlagSound(true);
      } else {
        playRevealSound(nextVal === 1);
      }
    },
    [board, paused, puzzle, solved]
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (endModalOpen) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (event.key === 'Escape') {
        if (!solved) {
          event.preventDefault();
          setPaused((p) => !p);
        }
        return;
      }

      if (event.key === ' ') {
        if (target?.tagName === 'BUTTON') target.blur();
        if (paused) {
          event.preventDefault();
          setPaused(false);
          return;
        }
        if (solved) {
          event.preventDefault();
          startNewPuzzle(size);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [endModalOpen, paused, size, solved, startNewPuzzle]);

  const n = puzzle.n;
  const sizeOptions: SelectOption<TangoSize>[] = [
    { value: '6', label: '6×6' },
    { value: '8', label: '8×8' },
    { value: '10', label: '10×10' },
  ];

  const filledCount = useMemo(() => {
    let count = 0;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) if (board[r][c] !== 0) count++;
    }
    return count;
  }, [board, n]);

  return (
    <div
      className={`w-full ${
        n >= 10 ? 'max-w-[420px]' : 'max-w-[380px]'
      } flex flex-col items-center gap-4`}
    >
      {!fullscreen && (
        <div className="w-full flex items-center justify-between gap-3">
          {!hideStats ? (
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1.5 text-ink-strong">
                <Timer className="h-4 w-4 text-ink-subtle" strokeWidth={1.75} />
                <span className="font-mono tabular-nums text-base font-semibold">
                  {formatTimeShort(elapsedMs)}
                </span>
              </div>
              <div className="h-4 w-px bg-line-subtle" aria-hidden="true" />
              <span className="font-mono tabular-nums text-xs text-ink-subtle">
                {filledCount}/{n * n}
              </span>
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <SelectDropdown
              value={size}
              options={sizeOptions}
              onChange={startNewPuzzle}
              ariaLabel="Select Tango grid size"
              className="w-24"
            />

            <IconButton
              variant="outline"
              size="lg"
              label="Clear entries"
              disabled={solved}
              onClick={() => setBoard(puzzle.givens.map((row) => [...row]))}
            >
              <Eraser className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>

            <IconButton
              variant="outline"
              size="lg"
              label={paused ? 'Resume' : 'Pause'}
              disabled={solved}
              onClick={() => setPaused((p) => !p)}
            >
              {paused ? (
                <Play className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Pause className="h-4 w-4" strokeWidth={1.75} />
              )}
            </IconButton>

            <IconButton
              variant="solid"
              size="lg"
              label="New puzzle"
              onClick={() => startNewPuzzle(size)}
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
          </div>
        </div>
      )}

      <div
        className="relative w-full aspect-square bg-surface border border-line-strong rounded-xl select-none"
        onContextMenu={(e) => e.preventDefault()}
      >
        <div
          className="w-full h-full grid rounded-xl overflow-hidden"
          style={{
            gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${n}, minmax(0, 1fr))`,
          }}
        >
          {board.map((row, r) =>
            row.map((val, c) => {
              const isGiven = puzzle.givens[r][c] !== 0;
              const hasConflict = evaluation.cellConflicts[r][c];
              const iconSize =
                n >= 10
                  ? 'h-4 w-4'
                  : n === 8
                    ? 'h-5 w-5'
                    : 'h-6 w-6';

              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  disabled={isGiven}
                  onClick={() => cycleCell(r, c, false)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    cycleCell(r, c, true);
                  }}
                  aria-label={`Row ${r + 1} Column ${c + 1}: ${
                    val === 1 ? 'Sun' : val === 2 ? 'Moon' : 'Empty'
                  }`}
                  className={`relative flex items-center justify-center transition-colors duration-100 ${
                    c < n - 1 ? 'border-r border-line-subtle' : ''
                  } ${r < n - 1 ? 'border-b border-line-subtle' : ''} ${
                    hasConflict
                      ? 'bg-danger text-danger-ink'
                      : isGiven
                        ? 'bg-subtle text-ink-strong cursor-default'
                        : 'bg-surface hover:bg-hover text-ink-strong cursor-pointer'
                  }`}
                >
                  {val === 1 && (
                    <Sun
                      className={`${iconSize} ${
                        hasConflict ? 'text-danger-icon' : 'text-ink-strong'
                      }`}
                      strokeWidth={isGiven ? 2.25 : 1.75}
                    />
                  )}
                  {val === 2 && (
                    <Moon
                      className={`${iconSize} ${
                        hasConflict ? 'text-danger-icon' : 'text-ink-strong'
                      }`}
                      strokeWidth={isGiven ? 2.25 : 1.75}
                      fill="currentColor"
                    />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Horizontal (= / ×) edge clues */}
        {puzzle.hClues.map((row, r) =>
          row.map((clue, c) => {
            if (!clue) return null;
            const conflict = evaluation.hConflicts[r][c];
            return (
              <span
                key={`hc-${r}-${c}`}
                aria-hidden="true"
                style={{
                  left: `${((c + 1) / n) * 100}%`,
                  top: `${((r + 0.5) / n) * 100}%`,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 z-[5] pointer-events-none flex items-center justify-center rounded-full border font-mono font-bold leading-none ${
                  n >= 10
                    ? 'w-4 h-4 text-[10px]'
                    : 'w-[18px] h-[18px] text-[11px]'
                } ${
                  conflict
                    ? 'bg-danger border-danger-line text-danger-ink'
                    : 'bg-surface border-line-strong text-ink-strong'
                }`}
              >
                {clue === '=' ? '=' : '×'}
              </span>
            );
          })
        )}

        {/* Vertical (= / ×) edge clues */}
        {puzzle.vClues.map((row, r) =>
          row.map((clue, c) => {
            if (!clue) return null;
            const conflict = evaluation.vConflicts[r][c];
            return (
              <span
                key={`vc-${r}-${c}`}
                aria-hidden="true"
                style={{
                  left: `${((c + 0.5) / n) * 100}%`,
                  top: `${((r + 1) / n) * 100}%`,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 z-[5] pointer-events-none flex items-center justify-center rounded-full border font-mono font-bold leading-none ${
                  n >= 10
                    ? 'w-4 h-4 text-[10px]'
                    : 'w-[18px] h-[18px] text-[11px]'
                } ${
                  conflict
                    ? 'bg-danger border-danger-line text-danger-ink'
                    : 'bg-surface border-line-strong text-ink-strong'
                }`}
              >
                {clue === '=' ? '=' : '×'}
              </span>
            );
          })
        )}

        {paused && (
          <div className="absolute inset-0 bg-surface-glass backdrop-blur-xs rounded-xl flex items-center justify-center z-10">
            <IconButton
              variant="solid"
              size="lg"
              label="Resume"
              onClick={() => setPaused(false)}
            >
              <Play className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
          </div>
        )}
      </div>

      <GameEndModal
        open={endModalOpen && solved}
        outcome="won"
        title="Solved"
        metric={formatTimeShort(elapsedMs)}
        onClose={() => setEndModalOpen(false)}
        onRestart={() => startNewPuzzle(size)}
      />
    </div>
  );
}
