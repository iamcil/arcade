import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Minus, Pause, Play, RotateCcw, Timer, X } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playFlagSound, playRevealSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { SelectDropdown, type SelectOption } from '../ui/SelectDropdown';
import { GameEndModal } from './GameEndModal';
import { formatTimeShort } from './MinesweeperGame';

interface PearlGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

type PearlSize = '6' | '8' | '10' | '12';
type PearlType = 'W' | 'B' | null;
// 0 = empty, 1 = line, 2 = cross
type EdgeState = 0 | 1 | 2;

interface PearlSession {
  size: PearlSize;
  pearls: PearlType[][];
  hEdges: EdgeState[][];
  vEdges: EdgeState[][];
  elapsedMs: number;
  solved: boolean;
  paused: boolean;
}

function generateMasyu(n: number): PearlType[][] {
  for (let attempt = 0; attempt < 30; attempt++) {
    const visited = Array.from({ length: n }, () => Array(n).fill(false));
    const sr = Math.floor(Math.random() * (n - 1));
    const sc = Math.floor(Math.random() * (n - 1));

    // Seed 2x2 cycle clockwise
    let cycle: Array<[number, number]> = [
      [sr, sc],
      [sr, sc + 1],
      [sr + 1, sc + 1],
      [sr + 1, sc],
    ];
    for (const [r, c] of cycle) visited[r][c] = true;

    // Expand edges outward into adjacent unvisited pairs
    for (let step = 0; step < n * n * 4; step++) {
      const idx = Math.floor(Math.random() * cycle.length);
      const nextIdx = (idx + 1) % cycle.length;
      const [r1, c1] = cycle[idx];
      const [r2, c2] = cycle[nextIdx];

      const dirs: Array<[number, number]> =
        r1 === r2
          ? [
              [-1, 0],
              [1, 0],
            ]
          : [
              [0, -1],
              [0, 1],
            ];
      if (Math.random() < 0.5) dirs.reverse();

      for (const [dr, dc] of dirs) {
        const nr1 = r1 + dr;
        const nc1 = c1 + dc;
        const nr2 = r2 + dr;
        const nc2 = c2 + dc;
        if (
          nr1 >= 0 &&
          nr1 < n &&
          nc1 >= 0 &&
          nc1 < n &&
          nr2 >= 0 &&
          nr2 < n &&
          nc2 >= 0 &&
          nc2 < n &&
          !visited[nr1][nc1] &&
          !visited[nr2][nc2]
        ) {
          visited[nr1][nc1] = true;
          visited[nr2][nc2] = true;
          cycle = [
            ...cycle.slice(0, idx + 1),
            [nr1, nc1],
            [nr2, nc2],
            ...cycle.slice(idx + 1),
          ];
          break;
        }
      }
    }

    const L = cycle.length;
    if (L < 10) continue;

    const isStraight = (i: number): boolean => {
      const [pr, pc] = cycle[(i - 1 + L) % L];
      const [nr, nc] = cycle[(i + 1) % L];
      return pr === nr || pc === nc;
    };

    const whites: Array<[number, number]> = [];
    const blacks: Array<[number, number]> = [];

    for (let i = 0; i < L; i++) {
      const straight = isStraight(i);
      const prevStraight = isStraight((i - 1 + L) % L);
      const nextStraight = isStraight((i + 1) % L);

      if (straight && (!prevStraight || !nextStraight)) {
        whites.push(cycle[i]);
      } else if (!straight && prevStraight && nextStraight) {
        blacks.push(cycle[i]);
      }
    }

    if (whites.length + blacks.length < 4) continue;

    const pearls: PearlType[][] = Array.from({ length: n }, () =>
      Array<PearlType>(n).fill(null)
    );
    const keepW = n >= 10 ? 0.84 : 0.74;
    const keepB = n >= 10 ? 0.86 : 0.78;
    for (const [r, c] of whites) {
      if (Math.random() < keepW) pearls[r][c] = 'W';
    }
    for (const [r, c] of blacks) {
      if (Math.random() < keepB) pearls[r][c] = 'B';
    }

    // Ensure minimum pearl count scales with board size
    let count = 0;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) if (pearls[r][c]) count++;
    }
    const minPearls = Math.max(4, Math.floor(n * 1.4));
    if (count < minPearls) {
      for (const [r, c] of whites) {
        if (count >= minPearls) break;
        if (!pearls[r][c]) {
          pearls[r][c] = 'W';
          count++;
        }
      }
      for (const [r, c] of blacks) {
        if (count >= minPearls) break;
        if (!pearls[r][c]) {
          pearls[r][c] = 'B';
          count++;
        }
      }
    }
    return pearls;
  }

  return Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (_, c) =>
      r === 1 && c === 1
        ? 'B'
        : r === 1 && c === 3
          ? 'W'
          : r === 4 && c === 4
            ? 'B'
            : r === 4 && c === 2
              ? 'W'
              : null
    )
  );
}

function createEmptyEdges(n: number): {
  hEdges: EdgeState[][];
  vEdges: EdgeState[][];
} {
  return {
    hEdges: Array.from({ length: n }, () => Array<EdgeState>(n - 1).fill(0)),
    vEdges: Array.from({ length: n - 1 }, () => Array<EdgeState>(n).fill(0)),
  };
}

function evaluatePearl(
  pearls: PearlType[][],
  hEdges: EdgeState[][],
  vEdges: EdgeState[][]
): {
  vertexError: boolean[][];
  solved: boolean;
} {
  const n = pearls.length;
  const vertexError = Array.from({ length: n }, () => Array(n).fill(false));

  const getNeighbors = (r: number, c: number): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    if (r > 0 && vEdges[r - 1][c] === 1) out.push([r - 1, c]);
    if (r < n - 1 && vEdges[r][c] === 1) out.push([r + 1, c]);
    if (c > 0 && hEdges[r][c - 1] === 1) out.push([r, c - 1]);
    if (c < n - 1 && hEdges[r][c] === 1) out.push([r, c + 1]);
    return out;
  };

  let activeNodes = 0;
  let totalEdges = 0;
  let start: [number, number] | null = null;
  let hasDegConflict = false;
  let allDeg2Or0 = true;

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const nbs = getNeighbors(r, c);
      totalEdges += nbs.length;
      if (nbs.length > 0) {
        activeNodes++;
        if (!start) start = [r, c];
      }
      if (nbs.length > 2) {
        vertexError[r][c] = true;
        hasDegConflict = true;
      }
      if (nbs.length !== 0 && nbs.length !== 2) {
        allDeg2Or0 = false;
      }
    }
  }
  totalEdges /= 2;

  const isStraightNode = (r: number, c: number): boolean | null => {
    const nbs = getNeighbors(r, c);
    if (nbs.length !== 2) return null;
    return nbs[0][0] === nbs[1][0] || nbs[0][1] === nbs[1][1];
  };

  let allPearlsSatisfied = true;

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const pearl = pearls[r][c];
      if (!pearl) continue;

      const nbs = getNeighbors(r, c);
      if (nbs.length !== 2) {
        allPearlsSatisfied = false;
        // Detect early violation if two perpendicular edges hit a White pearl, or two collinear hit a Black pearl
        if (nbs.length === 2) break;
        continue;
      }

      const straight = nbs[0][0] === nbs[1][0] || nbs[0][1] === nbs[1][1];

      if (pearl === 'W') {
        if (!straight) {
          vertexError[r][c] = true;
          allPearlsSatisfied = false;
          continue;
        }
        const s1 = isStraightNode(nbs[0][0], nbs[0][1]);
        const s2 = isStraightNode(nbs[1][0], nbs[1][1]);
        if (s1 === true && s2 === true) {
          vertexError[r][c] = true;
          allPearlsSatisfied = false;
        } else if (s1 === false || s2 === false) {
          // Valid turn on at least one side
        } else {
          allPearlsSatisfied = false;
        }
      } else {
        if (straight) {
          vertexError[r][c] = true;
          allPearlsSatisfied = false;
          continue;
        }
        const s1 = isStraightNode(nbs[0][0], nbs[0][1]);
        const s2 = isStraightNode(nbs[1][0], nbs[1][1]);
        if (s1 === false || s2 === false) {
          vertexError[r][c] = true;
          allPearlsSatisfied = false;
        } else if (s1 !== true || s2 !== true) {
          allPearlsSatisfied = false;
        }
      }
    }
  }

  let singleLoop = false;
  if (!hasDegConflict && allDeg2Or0 && totalEdges > 0 && start) {
    const vis = Array.from({ length: n }, () => Array(n).fill(false));
    const q: Array<[number, number]> = [start];
    vis[start[0]][start[1]] = true;
    let seen = 0;
    while (q.length > 0) {
      const [r, c] = q.shift()!;
      seen++;
      for (const [nr, nc] of getNeighbors(r, c)) {
        if (!vis[nr][nc]) {
          vis[nr][nc] = true;
          q.push([nr, nc]);
        }
      }
    }
    singleLoop = seen === activeNodes;
  }

  return {
    vertexError,
    solved: singleLoop && allPearlsSatisfied,
  };
}

export function PearlGame({ hideStats, fullscreen }: PearlGameProps) {
  const saved = useRef(loadGameSession<PearlSession>('pearl')).current;

  const initialSize: PearlSize =
    saved?.size === '6' ||
    saved?.size === '8' ||
    saved?.size === '10' ||
    saved?.size === '12'
      ? saved.size
      : '6';
  const initialN = Number(initialSize);

  const [size, setSize] = useState<PearlSize>(initialSize);
  const [pearls, setPearls] = useState<PearlType[][]>(() =>
    saved?.pearls?.length === initialN ? saved.pearls : generateMasyu(initialN)
  );
  const initialEdges = useRef(
    saved?.hEdges?.length === initialN && saved?.vEdges?.length === initialN - 1
      ? { hEdges: saved.hEdges, vEdges: saved.vEdges }
      : createEmptyEdges(initialN)
  ).current;

  const [hEdges, setHEdges] = useState<EdgeState[][]>(initialEdges.hEdges);
  const [vEdges, setVEdges] = useState<EdgeState[][]>(initialEdges.vEdges);
  const [tool, setTool] = useState<'line' | 'cross'>('line');
  const [elapsedMs, setElapsedMs] = useState<number>(saved?.elapsedMs ?? 0);
  const [solved, setSolved] = useState<boolean>(saved?.solved ?? false);
  const [paused, setPaused] = useState<boolean>(
    saved && !saved.solved && saved.elapsedMs > 0 ? true : false
  );
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.solved ?? false);

  const dragCellRef = useRef<{ r: number; c: number; mark: EdgeState } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const latestRef = useRef<PearlSession>({
    size,
    pearls,
    hEdges,
    vEdges,
    elapsedMs,
    solved,
    paused,
  });
  latestRef.current = { size, pearls, hEdges, vEdges, elapsedMs, solved, paused };

  useEffect(() => {
    saveGameSession('pearl', latestRef.current);
  }, [size, pearls, hEdges, vEdges, elapsedMs, solved, paused]);

  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveGameSession('pearl', {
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
    const stop = () => {
      dragCellRef.current = null;
    };
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, []);

  const evaluation = useMemo(
    () => evaluatePearl(pearls, hEdges, vEdges),
    [pearls, hEdges, vEdges]
  );

  const startNewPuzzle = useCallback((nextSize: PearlSize) => {
    const n = Number(nextSize);
    const empty = createEmptyEdges(n);
    setSize(nextSize);
    setPearls(generateMasyu(n));
    setHEdges(empty.hEdges);
    setVEdges(empty.vEdges);
    setElapsedMs(0);
    setPaused(false);
    setSolved(false);
    setEndModalOpen(false);
  }, []);

  const updateEdge = useCallback(
    (kind: 'h' | 'v', r: number, c: number, desired: EdgeState) => {
      if (solved || paused) return;
      const nextH = hEdges.map((row) => [...row]);
      const nextV = vEdges.map((row) => [...row]);
      if (kind === 'h') {
        if (nextH[r][c] === desired) return;
        nextH[r][c] = desired;
      } else {
        if (nextV[r][c] === desired) return;
        nextV[r][c] = desired;
      }
      setHEdges(nextH);
      setVEdges(nextV);

      if (evaluatePearl(pearls, nextH, nextV).solved) {
        setSolved(true);
        setEndModalOpen(true);
        playWinSound();
      } else if (desired === 2) {
        playFlagSound(true);
      } else {
        playRevealSound(desired === 1);
      }
    },
    [hEdges, paused, pearls, solved, vEdges]
  );

  const toggleEdge = useCallback(
    (kind: 'h' | 'v', r: number, c: number, rightClick: boolean) => {
      const useCross = rightClick || tool === 'cross';
      const targetVal: EdgeState = useCross ? 2 : 1;
      const cur = kind === 'h' ? hEdges[r][c] : vEdges[r][c];
      updateEdge(kind, r, c, cur === targetVal ? 0 : targetVal);
    },
    [hEdges, tool, updateEdge, vEdges]
  );

  const n = Number(size);
  const cellPx = 44;
  const vb = n * cellPx;

  const getCellFromClient = useCallback(
    (clientX: number, clientY: number): { r: number; c: number } | null => {
      const el = svgRef.current;
      if (!el) return null;
      const box = el.getBoundingClientRect();
      const c = Math.floor(((clientX - box.left) / box.width) * n);
      const r = Math.floor(((clientY - box.top) / box.height) * n);
      if (r < 0 || r >= n || c < 0 || c >= n) return null;
      return { r, c };
    },
    [n]
  );

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragCellRef.current;
    if (!drag || solved || paused) return;
    const cell = getCellFromClient(e.clientX, e.clientY);
    if (!cell) return;
    const dr = cell.r - drag.r;
    const dc = cell.c - drag.c;
    if (Math.abs(dr) + Math.abs(dc) !== 1) return;

    if (dr === 0) {
      updateEdge('h', drag.r, Math.min(drag.c, cell.c), drag.mark);
    } else {
      updateEdge('v', Math.min(drag.r, cell.r), drag.c, drag.mark);
    }
    dragCellRef.current = { r: cell.r, c: cell.c, mark: drag.mark };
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

  const sizeOptions: SelectOption<PearlSize>[] = [
    { value: '6', label: '6×6' },
    { value: '8', label: '8×8' },
    { value: '10', label: '10×10' },
    { value: '12', label: '12×12' },
  ];

  return (
    <div
      className={`w-full ${
        n >= 12 ? 'max-w-[440px]' : n >= 10 ? 'max-w-[410px]' : 'max-w-[390px]'
      } flex flex-col items-center gap-4`}
    >
      {!fullscreen && (
        <div className="w-full flex items-center justify-between gap-3">
          {!hideStats ? (
            <div className="flex items-center gap-1.5 text-ink-strong">
              <Timer className="h-4 w-4 text-ink-subtle" strokeWidth={1.75} />
              <span className="font-mono tabular-nums text-base font-semibold">
                {formatTimeShort(elapsedMs)}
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
              ariaLabel="Select Pearl grid size"
              className="w-24"
            />

            <IconButton
              variant={tool === 'cross' ? 'solid' : 'outline'}
              size="lg"
              label={tool === 'cross' ? 'Loop mode' : 'Exclude edge (×) mode'}
              onClick={() => setTool((t) => (t === 'line' ? 'cross' : 'line'))}
            >
              {tool === 'cross' ? (
                <X className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Minus className="h-4 w-4" strokeWidth={1.75} />
              )}
            </IconButton>

            <IconButton
              variant="outline"
              size="lg"
              label="Clear loop"
              disabled={solved}
              onClick={() => {
                const empty = createEmptyEdges(n);
                setHEdges(empty.hEdges);
                setVEdges(empty.vEdges);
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
          onPointerMove={handleSvgPointerMove}
          className="w-full h-full block touch-none"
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

          {/* Cell-center drag targets */}
          {Array.from({ length: n }, (_, r) =>
            Array.from({ length: n }, (_, c) => (
              <rect
                key={`cell-${r}-${c}`}
                x={c * cellPx}
                y={r * cellPx}
                width={cellPx}
                height={cellPx}
                fill="transparent"
                onPointerDown={(e) => {
                  if (solved || paused || e.button === 2) return;
                  dragCellRef.current = {
                    r,
                    c,
                    mark: tool === 'cross' ? 2 : 1,
                  };
                }}
              />
            ))
          )}

          {/* Horizontal loop segments */}
          {hEdges.map((row, r) =>
            row.map((state, c) => {
              const x1 = (c + 0.5) * cellPx;
              const x2 = (c + 1.5) * cellPx;
              const y = (r + 0.5) * cellPx;
              const mx = (x1 + x2) / 2;
              return (
                <g key={`h-${r}-${c}`}>
                  {state === 1 && (
                    <line
                      x1={x1}
                      y1={y}
                      x2={x2}
                      y2={y}
                      stroke="currentColor"
                      className="text-ink-strong pointer-events-none"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                    />
                  )}
                  {state === 2 && (
                    <g
                      className="text-ink-subtle pointer-events-none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                    >
                      <line x1={mx - 4} y1={y - 4} x2={mx + 4} y2={y + 4} />
                      <line x1={mx + 4} y1={y - 4} x2={mx - 4} y2={y + 4} />
                    </g>
                  )}
                  <circle
                    cx={mx}
                    cy={y}
                    r={13}
                    fill="transparent"
                    className="cursor-pointer touch-manipulation"
                    onClick={() => toggleEdge('h', r, c, false)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      toggleEdge('h', r, c, true);
                    }}
                  />
                </g>
              );
            })
          )}

          {/* Vertical loop segments */}
          {vEdges.map((row, r) =>
            row.map((state, c) => {
              const x = (c + 0.5) * cellPx;
              const y1 = (r + 0.5) * cellPx;
              const y2 = (r + 1.5) * cellPx;
              const my = (y1 + y2) / 2;
              return (
                <g key={`v-${r}-${c}`}>
                  {state === 1 && (
                    <line
                      x1={x}
                      y1={y1}
                      x2={x}
                      y2={y2}
                      stroke="currentColor"
                      className="text-ink-strong pointer-events-none"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                    />
                  )}
                  {state === 2 && (
                    <g
                      className="text-ink-subtle pointer-events-none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                    >
                      <line x1={x - 4} y1={my - 4} x2={x + 4} y2={my + 4} />
                      <line x1={x + 4} y1={my - 4} x2={x - 4} y2={my + 4} />
                    </g>
                  )}
                  <circle
                    cx={x}
                    cy={my}
                    r={13}
                    fill="transparent"
                    className="cursor-pointer touch-manipulation"
                    onClick={() => toggleEdge('v', r, c, false)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      toggleEdge('v', r, c, true);
                    }}
                  />
                </g>
              );
            })
          )}

          {/* Pearls and vertex conflict dots */}
          {pearls.map((row, r) =>
            row.map((pearl, c) => {
              const cx = (c + 0.5) * cellPx;
              const cy = (r + 0.5) * cellPx;
              const hasErr = evaluation.vertexError[r][c];
              if (!pearl) {
                return hasErr ? (
                  <circle
                    key={`err-${r}-${c}`}
                    cx={cx}
                    cy={cy}
                    r={4.5}
                    style={{ fill: 'var(--danger-icon)' }}
                    className="pointer-events-none"
                  />
                ) : null;
              }
              return (
                <circle
                  key={`pearl-${r}-${c}`}
                  cx={cx}
                  cy={cy}
                  r={n >= 12 ? 9 : n >= 8 ? 10 : 11}
                  style={{
                    fill:
                      pearl === 'B'
                        ? hasErr
                          ? 'var(--danger-text-muted)'
                          : 'var(--text-strong)'
                        : 'var(--bg-surface)',
                    stroke: hasErr ? 'var(--danger-icon)' : 'var(--text-strong)',
                  }}
                  strokeWidth="2.25"
                  className="pointer-events-none"
                />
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
        title="Solved"
        metric={formatTimeShort(elapsedMs)}
        onClose={() => setEndModalOpen(false)}
        onRestart={() => startNewPuzzle(size)}
      />
    </div>
  );
}
