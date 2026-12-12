import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playFlagSound, playRevealSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { SelectDropdown, type SelectOption } from '../ui/SelectDropdown';
import { GameEndModal } from './GameEndModal';
import { formatTimeShort } from './MinesweeperGame';

interface NumberlinkGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

type NumberlinkSize = '5' | '6' | '7' | '8' | '9';

interface NumberlinkPuzzle {
  n: number;
  endpoints: number[][]; // 0 = empty, 1..k = number endpoint
  pairCount: number;
}

interface NumberlinkSession {
  size: NumberlinkSize;
  puzzle: NumberlinkPuzzle;
  paths: Record<number, Array<[number, number]>>;
  elapsedMs: number;
  solved: boolean;
  paused: boolean;
}

function generateScrambledHamiltonianPath(n: number): Array<[number, number]> {
  const path: Array<[number, number]> = [];
  for (let r = 0; r < n; r++) {
    if (r % 2 === 0) {
      for (let c = 0; c < n; c++) path.push([r, c]);
    } else {
      for (let c = n - 1; c >= 0; c--) path.push([r, c]);
    }
  }

  const L = path.length;
  const posIndex = new Map<string, number>();
  const rebuildIndex = () => {
    posIndex.clear();
    for (let i = 0; i < L; i++) {
      posIndex.set(`${path[i][0]},${path[i][1]}`, i);
    }
  };
  rebuildIndex();

  const moves = L * 18;
  for (let m = 0; m < moves; m++) {
    const fromStart = Math.random() < 0.5;
    const [er, ec] = fromStart ? path[0] : path[L - 1];
    const adjIndices: number[] = [];

    for (const [dr, dc] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const idx = posIndex.get(`${er + dr},${ec + dc}`);
      if (idx === undefined) continue;
      if (fromStart && idx >= 2) adjIndices.push(idx);
      if (!fromStart && idx <= L - 3) adjIndices.push(idx);
    }

    if (adjIndices.length === 0) continue;
    const j = adjIndices[Math.floor(Math.random() * adjIndices.length)];

    if (fromStart) {
      // Reverse path[0..j-1]
      let lo = 0;
      let hi = j - 1;
      while (lo < hi) {
        const tmp = path[lo];
        path[lo] = path[hi];
        path[hi] = tmp;
        posIndex.set(`${path[lo][0]},${path[lo][1]}`, lo);
        posIndex.set(`${path[hi][0]},${path[hi][1]}`, hi);
        lo++;
        hi--;
      }
    } else {
      // Reverse path[j+1..L-1]
      let lo = j + 1;
      let hi = L - 1;
      while (lo < hi) {
        const tmp = path[lo];
        path[lo] = path[hi];
        path[hi] = tmp;
        posIndex.set(`${path[lo][0]},${path[lo][1]}`, lo);
        posIndex.set(`${path[hi][0]},${path[hi][1]}`, hi);
        lo++;
        hi--;
      }
    }
  }

  return path;
}

function manhattan(a: [number, number], b: [number, number]): number {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
}

function countSelfTouches(segment: Array<[number, number]>): number {
  let touches = 0;
  for (let i = 0; i < segment.length; i++) {
    for (let j = i + 2; j < segment.length; j++) {
      if (manhattan(segment[i], segment[j]) === 1) {
        touches++;
      }
    }
  }
  return touches;
}

function buildNumberlinkFromSegments(
  n: number,
  segments: Array<Array<[number, number]>>
): NumberlinkPuzzle {
  const endpoints = Array.from({ length: n }, () => Array(n).fill(0));
  segments.forEach((seg, idx) => {
    const num = idx + 1;
    const [r1, c1] = seg[0];
    const [r2, c2] = seg[seg.length - 1];
    endpoints[r1][c1] = num;
    endpoints[r2][c2] = num;
  });

  return {
    n,
    endpoints,
    pairCount: segments.length,
  };
}

function generateNumberlinkPuzzle(n: number): NumberlinkPuzzle {
  const total = n * n;
  const targetPairs = n === 5 ? 4 : n === 6 ? 5 : n === 7 ? 6 : n === 8 ? 7 : 8;

  let bestSegments: Array<Array<[number, number]>> | null = null;
  let bestPenalty = Infinity;

  for (let attempt = 0; attempt < 90; attempt++) {
    const ham = generateScrambledHamiltonianPath(n);

    for (let splitTry = 0; splitTry < 14; splitTry++) {
      // Partition `total` into `targetPairs` segments of length >= 4
      const minLen = 4;
      const extra = total - targetPairs * minLen;
      if (extra < 0) continue;

      const cuts: number[] = [];
      for (let i = 0; i < targetPairs - 1; i++) {
        cuts.push(Math.floor(Math.random() * (extra + 1)));
      }
      cuts.sort((a, b) => a - b);

      const lengths: number[] = [];
      let prev = 0;
      for (const c of cuts) {
        lengths.push(minLen + (c - prev));
        prev = c;
      }
      lengths.push(minLen + (extra - prev));

      const segments: Array<Array<[number, number]>> = [];
      let cursor = 0;
      let penalty = 0;
      for (const len of lengths) {
        const seg = ham.slice(cursor, cursor + len);
        cursor += len;
        segments.push(seg);

        const dist = manhattan(seg[0], seg[seg.length - 1]);
        if (dist <= 1) penalty += 1000;
        else if (dist === 2) penalty += 3;
        penalty += countSelfTouches(seg) * 10;
      }

      if (penalty === 0) {
        bestSegments = segments;
        bestPenalty = 0;
        break;
      }
      if (penalty < bestPenalty) {
        bestPenalty = penalty;
        bestSegments = segments;
      }
    }

    if (bestPenalty === 0) break;
  }

  // Deterministic single-Hamiltonian-path fallback (always 100% solvable)
  let chosen = bestSegments;
  if (!chosen) {
    const ham = generateScrambledHamiltonianPath(n);
    const chunk = Math.floor(total / targetPairs);
    chosen = Array.from({ length: targetPairs }, (_, idx) => {
      const start = idx * chunk;
      const end = idx === targetPairs - 1 ? total : (idx + 1) * chunk;
      return ham.slice(start, end);
    });
  }

  const puzzle = buildNumberlinkFromSegments(n, chosen);

  // Verify the partition itself is a valid, full-grid solution
  const solutionPaths: Record<number, Array<[number, number]>> = {};
  chosen.forEach((seg, idx) => {
    solutionPaths[idx + 1] = seg;
  });
  if (!evaluateNumberlink(puzzle, solutionPaths).solved) {
    // Regenerate cleanly from fresh deterministic snake if anything was inconsistent
    const snake: Array<[number, number]> = [];
    for (let r = 0; r < n; r++) {
      if (r % 2 === 0) {
        for (let c = 0; c < n; c++) snake.push([r, c]);
      } else {
        for (let c = n - 1; c >= 0; c--) snake.push([r, c]);
      }
    }
    const chunk = Math.floor(total / targetPairs);
    const fallbackSegs = Array.from({ length: targetPairs }, (_, idx) => {
      const start = idx * chunk;
      const end = idx === targetPairs - 1 ? total : (idx + 1) * chunk;
      return snake.slice(start, end);
    });
    return buildNumberlinkFromSegments(n, fallbackSegs);
  }

  return puzzle;
}

function isPathComplete(
  endpoints: number[][],
  num: number,
  path: Array<[number, number]> | undefined
): boolean {
  if (!path || path.length < 2) return false;
  const first = path[0];
  const last = path[path.length - 1];
  if (first[0] === last[0] && first[1] === last[1]) return false;
  return (
    endpoints[first[0]]?.[first[1]] === num &&
    endpoints[last[0]]?.[last[1]] === num
  );
}

function evaluateNumberlink(
  puzzle: NumberlinkPuzzle,
  paths: Record<number, Array<[number, number]>>
): {
  completedPairs: Set<number>;
  coveredCells: number;
  solved: boolean;
} {
  const completedPairs = new Set<number>();
  const covered = new Set<string>();

  for (let num = 1; num <= puzzle.pairCount; num++) {
    const p = paths[num];
    if (!p) continue;
    for (const [r, c] of p) {
      covered.add(`${r},${c}`);
    }
    if (isPathComplete(puzzle.endpoints, num, p)) {
      completedPairs.add(num);
    }
  }

  // Also ensure all endpoints are counted if paths don't cover them
  for (let r = 0; r < puzzle.n; r++) {
    for (let c = 0; c < puzzle.n; c++) {
      if (puzzle.endpoints[r][c] > 0) {
        covered.add(`${r},${c}`);
      }
    }
  }

  const allComplete = completedPairs.size === puzzle.pairCount;
  const allCovered = covered.size === puzzle.n * puzzle.n;

  return {
    completedPairs,
    coveredCells: covered.size,
    solved: allComplete && allCovered,
  };
}

export function NumberlinkGame({ hideStats, fullscreen }: NumberlinkGameProps) {
  const saved = useRef(loadGameSession<NumberlinkSession>('numberlink')).current;

  const initialSize: NumberlinkSize =
    saved?.size === '5' ||
    saved?.size === '6' ||
    saved?.size === '7' ||
    saved?.size === '8' ||
    saved?.size === '9'
      ? saved.size
      : '6';
  const initialN = Number(initialSize);

  const [size, setSize] = useState<NumberlinkSize>(initialSize);
  const [puzzle, setPuzzle] = useState<NumberlinkPuzzle>(() =>
    saved?.puzzle?.n === initialN && saved.puzzle.endpoints?.length === initialN
      ? saved.puzzle
      : generateNumberlinkPuzzle(initialN)
  );
  const [paths, setPaths] = useState<Record<number, Array<[number, number]>>>(
    () => saved?.paths ?? {}
  );
  const [activeNum, setActiveNum] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number>(saved?.elapsedMs ?? 0);
  const [solved, setSolved] = useState<boolean>(saved?.solved ?? false);
  const [paused, setPaused] = useState<boolean>(
    saved && !saved.solved && saved.elapsedMs > 0 ? true : false
  );
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.solved ?? false);

  const svgRef = useRef<SVGSVGElement>(null);
  const pathsRef = useRef<Record<number, Array<[number, number]>>>(paths);
  pathsRef.current = paths;
  const draggingNumRef = useRef<number | null>(null);
  const movedDuringDragRef = useRef<boolean>(false);

  const latestRef = useRef<NumberlinkSession>({
    size,
    puzzle,
    paths,
    elapsedMs,
    solved,
    paused,
  });
  latestRef.current = { size, puzzle, paths, elapsedMs, solved, paused };

  useEffect(() => {
    saveGameSession('numberlink', latestRef.current);
  }, [size, puzzle, paths, elapsedMs, solved, paused]);

  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveGameSession('numberlink', {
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

  useEffect(() => {
    const stopDrag = () => {
      draggingNumRef.current = null;
      setActiveNum(null);
    };
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
    return () => {
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
    };
  }, []);

  const evaluation = useMemo(
    () => evaluateNumberlink(puzzle, paths),
    [puzzle, paths]
  );

  const startNewPuzzle = useCallback((nextSize: NumberlinkSize) => {
    const n = Number(nextSize);
    setSize(nextSize);
    setPuzzle(generateNumberlinkPuzzle(n));
    pathsRef.current = {};
    setPaths({});
    setActiveNum(null);
    draggingNumRef.current = null;
    setElapsedMs(0);
    setPaused(false);
    setSolved(false);
    setEndModalOpen(false);
  }, []);

  const findPathContaining = useCallback(
    (
      currentPaths: Record<number, Array<[number, number]>>,
      r: number,
      c: number
    ): { num: number; index: number } | null => {
      for (const [k, cells] of Object.entries(currentPaths)) {
        const idx = cells.findIndex(([pr, pc]) => pr === r && pc === c);
        if (idx !== -1) return { num: Number(k), index: idx };
      }
      return null;
    },
    []
  );

  const commitPaths = useCallback(
    (nextPaths: Record<number, Array<[number, number]>>) => {
      pathsRef.current = nextPaths;
      setPaths(nextPaths);
      if (evaluateNumberlink(puzzle, nextPaths).solved) {
        setSolved(true);
        setEndModalOpen(true);
        draggingNumRef.current = null;
        setActiveNum(null);
        playWinSound();
      }
    },
    [puzzle]
  );

  const clearNumberPath = useCallback(
    (num: number) => {
      if (solved || paused || !pathsRef.current[num]) return;
      const next = { ...pathsRef.current };
      delete next[num];
      playFlagSound(false);
      commitPaths(next);
    },
    [commitPaths, paused, solved]
  );

  const getCellFromPointer = useCallback(
    (clientX: number, clientY: number): [number, number] | null => {
      const el = svgRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const c = Math.floor(((clientX - rect.left) / rect.width) * puzzle.n);
      const r = Math.floor(((clientY - rect.top) / rect.height) * puzzle.n);
      if (r < 0 || r >= puzzle.n || c < 0 || c >= puzzle.n) return null;
      return [r, c];
    },
    [puzzle.n]
  );

  const handleBoardPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (solved || paused) return;
    const cell = getCellFromPointer(e.clientX, e.clientY);
    if (!cell) return;
    const [r, c] = cell;
    const curPaths = pathsRef.current;

    if (e.button === 2) {
      const ep = puzzle.endpoints[r][c];
      if (ep > 0) {
        clearNumberPath(ep);
        return;
      }
      const hit = findPathContaining(curPaths, r, c);
      if (hit) clearNumberPath(hit.num);
      return;
    }

    movedDuringDragRef.current = false;
    const ep = puzzle.endpoints[r][c];
    if (ep > 0) {
      const next = { ...curPaths, [ep]: [[r, c] as [number, number]] };
      draggingNumRef.current = ep;
      setActiveNum(ep);
      playRevealSound(false);
      pathsRef.current = next;
      setPaths(next);
      return;
    }

    const hit = findPathContaining(curPaths, r, c);
    if (hit) {
      const truncated = curPaths[hit.num].slice(0, hit.index + 1);
      const next = { ...curPaths, [hit.num]: truncated };
      draggingNumRef.current = hit.num;
      setActiveNum(hit.num);
      pathsRef.current = next;
      setPaths(next);
    }
  };

  const stepSingleCell = useCallback(
    (num: number, nr: number, nc: number): boolean => {
      const curPaths = pathsRef.current;
      const curPath = curPaths[num];
      if (!curPath || curPath.length === 0) return false;

      const [lr, lc] = curPath[curPath.length - 1];
      if (nr === lr && nc === lc) return false;
      if (Math.abs(nr - lr) + Math.abs(nc - lc) !== 1) return false;

      movedDuringDragRef.current = true;

      // Backtrack onto an earlier cell in the same path
      const existingIdx = curPath.findIndex(([pr, pc]) => pr === nr && pc === nc);
      if (existingIdx !== -1) {
        const nextPath = curPath.slice(0, existingIdx + 1);
        commitPaths({ ...curPaths, [num]: nextPath });
        return true;
      }

      // If path already reaches its target endpoint, only backtracking is allowed
      if (isPathComplete(puzzle.endpoints, num, curPath)) {
        return false;
      }

      // Cannot enter another number's endpoint
      const cellEp = puzzle.endpoints[nr][nc];
      if (cellEp > 0 && cellEp !== num) {
        return false;
      }

      const nextPaths = { ...curPaths };
      const hit = findPathContaining(nextPaths, nr, nc);
      if (hit && hit.num !== num) {
        if (hit.index <= 1) {
          delete nextPaths[hit.num];
        } else {
          nextPaths[hit.num] = nextPaths[hit.num].slice(0, hit.index);
        }
      }

      const updated = [...curPath, [nr, nc] as [number, number]];
      nextPaths[num] = updated;
      if (cellEp === num) {
        playRevealSound(true);
      }
      commitPaths(nextPaths);
      return true;
    },
    [commitPaths, findPathContaining, puzzle.endpoints]
  );

  const stepTowardCell = useCallback(
    (num: number, nr: number, nc: number) => {
      const curPath = pathsRef.current[num];
      if (!curPath || curPath.length === 0) return;

      const [lr, lc] = curPath[curPath.length - 1];
      if (nr === lr && nc === lc) return;

      const dr = nr - lr;
      const dc = nc - lc;
      const dist = Math.abs(dr) + Math.abs(dc);

      if (dist === 1) {
        stepSingleCell(num, nr, nc);
        return;
      }

      // Interpolate straight multi-cell jumps during fast dragging
      if (dr === 0 || dc === 0) {
        const sr = dr === 0 ? 0 : Math.sign(dr);
        const sc = dc === 0 ? 0 : Math.sign(dc);
        let r = lr;
        let c = lc;
        for (let step = 0; step < dist; step++) {
          r += sr;
          c += sc;
          if (!stepSingleCell(num, r, c)) break;
        }
        return;
      }

      // Interpolate 1-cell diagonal corner during fast dragging
      if (Math.abs(dr) === 1 && Math.abs(dc) === 1) {
        const opt1: [number, number] = [lr, nc];
        const opt2: [number, number] = [nr, lc];
        const isFree = ([cr, cc]: [number, number]) => {
          const ep = puzzle.endpoints[cr][cc];
          if (ep > 0 && ep !== num) return false;
          return findPathContaining(pathsRef.current, cr, cc) === null;
        };
        const corner = isFree(opt1)
          ? opt1
          : isFree(opt2)
            ? opt2
            : puzzle.endpoints[opt1[0]][opt1[1]] === 0
              ? opt1
              : opt2;
        if (stepSingleCell(num, corner[0], corner[1])) {
          stepSingleCell(num, nr, nc);
        }
      }
    },
    [findPathContaining, puzzle.endpoints, stepSingleCell]
  );

  const handleBoardPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const num = draggingNumRef.current;
    if (num === null || solved || paused) return;
    const cell = getCellFromPointer(e.clientX, e.clientY);
    if (!cell) return;
    stepTowardCell(num, cell[0], cell[1]);
  };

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
  const cellPx = 44;
  const vb = n * cellPx;

  const sizeOptions: SelectOption<NumberlinkSize>[] = [
    { value: '5', label: '5×5' },
    { value: '6', label: '6×6' },
    { value: '7', label: '7×7' },
    { value: '8', label: '8×8' },
    { value: '9', label: '9×9' },
  ];

  const allPairsDone = evaluation.completedPairs.size === puzzle.pairCount;

  return (
    <div
      className={`w-full ${
        n >= 8 ? 'max-w-[420px]' : 'max-w-[380px]'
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
                {evaluation.completedPairs.size}/{puzzle.pairCount}
              </span>
              {allPairsDone && !solved && (
                <span className="text-xs text-danger-icon font-medium">
                  Fill all cells
                </span>
              )}
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <SelectDropdown
              value={size}
              options={sizeOptions}
              onChange={startNewPuzzle}
              ariaLabel="Select Numberlink grid size"
              className="w-24"
            />

            <IconButton
              variant="outline"
              size="lg"
              label="Clear paths"
              disabled={solved}
              onClick={() => {
                pathsRef.current = {};
                setPaths({});
              }}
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
        className="relative w-full aspect-square bg-surface border border-line-strong rounded-xl overflow-hidden select-none touch-none"
        onContextMenu={(e) => e.preventDefault()}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${vb} ${vb}`}
          onPointerDown={handleBoardPointerDown}
          onPointerMove={handleBoardPointerMove}
          className="w-full h-full block touch-none cursor-pointer"
        >
          {/* Grid cell hairlines */}
          {Array.from({ length: n - 1 }, (_, i) => {
            const pos = (i + 1) * cellPx;
            return (
              <g key={i} className="pointer-events-none">
                <line
                  x1={0}
                  y1={pos}
                  x2={vb}
                  y2={pos}
                  stroke="currentColor"
                  className="text-line-subtle"
                  strokeWidth="1"
                />
                <line
                  x1={pos}
                  y1={0}
                  x2={pos}
                  y2={vb}
                  stroke="currentColor"
                  className="text-line-subtle"
                  strokeWidth="1"
                />
              </g>
            );
          })}

          {/* Subtle cell fill for occupied path cells */}
          {Object.entries(paths).map(([k, cells]) => {
            const num = Number(k);
            const isComplete = evaluation.completedPairs.has(num);
            return cells.map(([r, c]) => (
              <rect
                key={`bg-${num}-${r}-${c}`}
                x={c * cellPx + 1}
                y={r * cellPx + 1}
                width={cellPx - 2}
                height={cellPx - 2}
                rx={4}
                style={{
                  fill:
                    activeNum === num
                      ? 'var(--bg-hover-strong)'
                      : isComplete
                        ? 'var(--bg-subtle)'
                        : 'transparent',
                }}
                className="pointer-events-none"
              />
            ));
          })}

          {/* Drawn path strokes */}
          {Object.entries(paths).map(([k, cells]) => {
            if (cells.length < 2) return null;
            const num = Number(k);
            const points = cells
              .map(([r, c]) => `${(c + 0.5) * cellPx},${(r + 0.5) * cellPx}`)
              .join(' ');
            const isActive = activeNum === num;
            const isComplete = evaluation.completedPairs.has(num);

            return (
              <polyline
                key={`path-${num}`}
                points={points}
                fill="none"
                style={{
                  stroke: isActive || isComplete ? 'var(--text-strong)' : 'var(--text-muted)',
                }}
                strokeWidth={isActive ? 12 : 10}
                strokeLinecap="round"
                strokeLinejoin="round"
                className="pointer-events-none"
              />
            );
          })}

          {/* Number endpoints */}
          {puzzle.endpoints.map((row, r) =>
            row.map((num, c) => {
              if (num === 0) return null;
              const cx = (c + 0.5) * cellPx;
              const cy = (r + 0.5) * cellPx;
              const isComplete = evaluation.completedPairs.has(num);
              const isActive = activeNum === num;
              const radius = n >= 8 ? 14 : 15;

              return (
                <g key={`ep-${r}-${c}`} className="pointer-events-none">
                  <circle
                    cx={cx}
                    cy={cy}
                    r={radius}
                    style={{
                      fill: isComplete ? 'var(--accent-bg)' : 'var(--bg-surface)',
                      stroke: isActive ? 'var(--border-focus)' : 'var(--text-strong)',
                    }}
                    strokeWidth={isActive ? '2.5' : '1.75'}
                  />
                  <text
                    x={cx}
                    y={cy + 0.5}
                    textAnchor="middle"
                    dominantBaseline="central"
                    style={{
                      fill: isComplete ? 'var(--accent-fg)' : 'var(--text-strong)',
                    }}
                    className={`font-mono font-bold select-none ${
                      n >= 8 ? 'text-xs' : 'text-sm'
                    }`}
                  >
                    {num}
                  </text>
                </g>
              );
            })
          )}
        </svg>

        {paused && (
          <div className="absolute inset-0 bg-surface-glass backdrop-blur-xs flex items-center justify-center z-10">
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
        title="Connected"
        metric={formatTimeShort(elapsedMs)}
        onClose={() => setEndModalOpen(false)}
        onRestart={() => startNewPuzzle(size)}
      />
    </div>
  );
}
