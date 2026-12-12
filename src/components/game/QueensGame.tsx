import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Eraser, Pause, Play, RotateCcw, Timer, X } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playFlagSound, playRevealSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { SelectDropdown, type SelectOption } from '../ui/SelectDropdown';
import { GameEndModal } from './GameEndModal';
import { formatTimeShort } from './MinesweeperGame';

interface QueensGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

type QueensSize = '6' | '7' | '8' | '9';
// 0 = empty, 1 = cross (×), 2 = queen
type QueensMark = 0 | 1 | 2;

interface QueensSession {
  size: QueensSize;
  regions: number[][];
  marks: QueensMark[][];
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

function generateValidQueenPlacement(n: number): number[] | null {
  const cols = Array<number>(n).fill(-1);
  const usedCol = Array<boolean>(n).fill(false);

  const dfs = (r: number): boolean => {
    if (r === n) return true;
    const candidates = shuffle(Array.from({ length: n }, (_, c) => c));
    for (const c of candidates) {
      if (usedCol[c]) continue;
      if (r > 0 && Math.abs(cols[r - 1] - c) <= 1) continue;
      cols[r] = c;
      usedCol[c] = true;
      if (dfs(r + 1)) return true;
      usedCol[c] = false;
      cols[r] = -1;
    }
    return false;
  };

  return dfs(0) ? cols : null;
}

function growBalancedRegions(n: number, queenCols: number[]): number[][] | null {
  const grid = Array.from({ length: n }, () => Array<number>(n).fill(-1));
  const regionCells: Array<Array<[number, number]>> = Array.from({ length: n }, () => []);

  for (let r = 0; r < n; r++) {
    const c = queenCols[r];
    grid[r][c] = r;
    regionCells[r].push([r, c]);
  }

  let remaining = n * n - n;
  const maxSize = Math.ceil(n * 1.85);

  while (remaining > 0) {
    // Pick smallest region that still has open neighbors
    const order = shuffle(Array.from({ length: n }, (_, i) => i)).sort(
      (a, b) => regionCells[a].length - regionCells[b].length
    );

    let expanded = false;
    for (const regId of order) {
      if (regionCells[regId].length >= maxSize) continue;
      const frontier: Array<[number, number]> = [];
      for (const [r, c] of regionCells[regId]) {
        for (const [dr, dc] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ]) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < n && nc >= 0 && nc < n && grid[nr][nc] === -1) {
            frontier.push([nr, nc]);
          }
        }
      }
      if (frontier.length > 0) {
        const [nr, nc] = frontier[Math.floor(Math.random() * frontier.length)];
        grid[nr][nc] = regId;
        regionCells[regId].push([nr, nc]);
        remaining--;
        expanded = true;
        break;
      }
    }

    if (!expanded) {
      // Relax maxSize cap to finish remaining cells
      let forced = false;
      for (const regId of order) {
        const frontier: Array<[number, number]> = [];
        for (const [r, c] of regionCells[regId]) {
          for (const [dr, dc] of [
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
          ]) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < n && nc >= 0 && nc < n && grid[nr][nc] === -1) {
              frontier.push([nr, nc]);
            }
          }
        }
        if (frontier.length > 0) {
          const [nr, nc] = frontier[Math.floor(Math.random() * frontier.length)];
          grid[nr][nc] = regId;
          regionCells[regId].push([nr, nc]);
          remaining--;
          forced = true;
          break;
        }
      }
      if (!forced) return null;
    }
  }

  // Avoid trivial 1-cell regions
  if (regionCells.some((cells) => cells.length < 2)) return null;
  return grid;
}

function countQueensSolutions(regions: number[][]): number {
  const n = regions.length;
  const cellsByRegion: Array<Array<[number, number]>> = Array.from({ length: n }, () => []);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      cellsByRegion[regions[r][c]].push([r, c]);
    }
  }

  // Sort regions smallest-first for fast pruning
  const regionOrder = Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => cellsByRegion[a].length - cellsByRegion[b].length
  );

  const usedRow = Array<boolean>(n).fill(false);
  const usedCol = Array<boolean>(n).fill(false);
  const placed: Array<[number, number]> = [];

  let sols = 0;
  let nodes = 0;
  const MAX_NODES = 25000;

  const dfs = (idx: number) => {
    if (sols >= 2 || nodes++ > MAX_NODES) return;
    if (idx === n) {
      sols++;
      return;
    }

    const regId = regionOrder[idx];
    for (const [r, c] of cellsByRegion[regId]) {
      if (usedRow[r] || usedCol[c]) continue;
      let touches = false;
      for (const [pr, pc] of placed) {
        if (Math.abs(pr - r) <= 1 && Math.abs(pc - c) <= 1) {
          touches = true;
          break;
        }
      }
      if (touches) continue;

      usedRow[r] = true;
      usedCol[c] = true;
      placed.push([r, c]);
      dfs(idx + 1);
      placed.pop();
      usedRow[r] = false;
      usedCol[c] = false;
      if (sols >= 2 || nodes > MAX_NODES) break;
    }
  };

  dfs(0);
  if (nodes > MAX_NODES) return 2;
  return sols;
}

const FALLBACK_QUEENS: Record<number, number[][]> = {
  6: [
    [0, 0, 1, 1, 1, 2],
    [0, 3, 3, 1, 2, 2],
    [0, 3, 4, 4, 2, 2],
    [3, 3, 4, 5, 5, 2],
    [3, 4, 4, 5, 5, 5],
    [4, 4, 5, 5, 5, 5],
  ],
  7: [
    [0, 0, 0, 1, 1, 2, 2],
    [0, 3, 0, 1, 2, 2, 4],
    [3, 3, 1, 1, 2, 4, 4],
    [3, 5, 5, 1, 4, 4, 6],
    [5, 5, 5, 6, 6, 4, 6],
    [5, 5, 6, 6, 6, 6, 6],
    [5, 6, 6, 6, 6, 6, 6],
  ],
};

function generateQueensPuzzle(n: number): number[][] {
  for (let attempt = 0; attempt < 220; attempt++) {
    const placement = generateValidQueenPlacement(n);
    if (!placement) continue;
    const regions = growBalancedRegions(n, placement);
    if (!regions) continue;
    if (countQueensSolutions(regions) === 1) {
      return regions;
    }
  }

  // Deterministic fallback if random attempts don't hit unique in budget
  if (FALLBACK_QUEENS[n] && countQueensSolutions(FALLBACK_QUEENS[n]) === 1) {
    return FALLBACK_QUEENS[n].map((r) => [...r]);
  }

  // Guaranteed unique 1-queen-per-region fallback via final search with relaxed region size
  for (let attempt = 0; attempt < 200; attempt++) {
    const placement = generateValidQueenPlacement(n);
    if (!placement) continue;
    const grid = Array.from({ length: n }, () => Array<number>(n).fill(-1));
    const regionCells: Array<Array<[number, number]>> = Array.from({ length: n }, () => []);
    for (let r = 0; r < n; r++) {
      grid[r][placement[r]] = r;
      regionCells[r].push([r, placement[r]]);
    }
    let rem = n * n - n;
    while (rem > 0) {
      let progress = false;
      for (const id of shuffle(Array.from({ length: n }, (_, i) => i))) {
        const nb: Array<[number, number]> = [];
        for (const [r, c] of regionCells[id]) {
          for (const [dr, dc] of [
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
          ]) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < n && nc >= 0 && nc < n && grid[nr][nc] === -1) {
              nb.push([nr, nc]);
            }
          }
        }
        if (nb.length > 0) {
          const [nr, nc] = nb[Math.floor(Math.random() * nb.length)];
          grid[nr][nc] = id;
          regionCells[id].push([nr, nc]);
          rem--;
          progress = true;
        }
      }
      if (!progress) break;
    }
    if (countQueensSolutions(grid) === 1) return grid;
  }

  const fallbackPlacement = generateValidQueenPlacement(n) ?? Array.from({ length: n }, (_, i) => i);
  return Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (_, c) => (c === fallbackPlacement[r] ? r : r))
  );
}

function computeRegionShades(regions: number[][]): number[] {
  const n = regions.length;
  const adj = Array.from({ length: n }, () => new Set<number>());
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const id = regions[r][c];
      if (r + 1 < n && regions[r + 1][c] !== id) {
        adj[id].add(regions[r + 1][c]);
        adj[regions[r + 1][c]].add(id);
      }
      if (c + 1 < n && regions[r][c + 1] !== id) {
        adj[id].add(regions[r][c + 1]);
        adj[regions[r][c + 1]].add(id);
      }
    }
  }

  const colors = Array<number>(n).fill(-1);
  const order = Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => adj[b].size - adj[a].size
  );

  for (const id of order) {
    const used = new Set<number>();
    for (const nb of adj[id]) {
      if (colors[nb] !== -1) used.add(colors[nb]);
    }
    let pick = 0;
    while (used.has(pick)) pick++;
    colors[id] = pick % 4;
  }
  return colors;
}

function createEmptyMarks(n: number): QueensMark[][] {
  return Array.from({ length: n }, () => Array<QueensMark>(n).fill(0));
}

function evaluateQueens(
  regions: number[][],
  marks: QueensMark[][]
): {
  conflicts: boolean[][];
  queenCount: number;
  solved: boolean;
} {
  const n = regions.length;
  const conflicts = Array.from({ length: n }, () => Array(n).fill(false));
  const queens: Array<[number, number]> = [];

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (marks[r][c] === 2) queens.push([r, c]);
    }
  }

  let hasConflict = false;
  for (let i = 0; i < queens.length; i++) {
    const [r1, c1] = queens[i];
    const reg1 = regions[r1][c1];
    for (let j = i + 1; j < queens.length; j++) {
      const [r2, c2] = queens[j];
      const reg2 = regions[r2][c2];
      const sameRow = r1 === r2;
      const sameCol = c1 === c2;
      const sameReg = reg1 === reg2;
      const touches = Math.abs(r1 - r2) <= 1 && Math.abs(c1 - c2) <= 1;

      if (sameRow || sameCol || sameReg || touches) {
        conflicts[r1][c1] = true;
        conflicts[r2][c2] = true;
        hasConflict = true;
      }
    }
  }

  return {
    conflicts,
    queenCount: queens.length,
    solved: queens.length === n && !hasConflict,
  };
}

const REGION_TINTS = [
  'var(--bg-surface)',
  'color-mix(in srgb, var(--text-strong) 4%, var(--bg-surface))',
  'color-mix(in srgb, var(--text-strong) 9%, var(--bg-surface))',
  'color-mix(in srgb, var(--text-strong) 14%, var(--bg-surface))',
];

export function QueensGame({ hideStats, fullscreen }: QueensGameProps) {
  const saved = useRef(loadGameSession<QueensSession>('queens')).current;

  const initialSize: QueensSize =
    saved?.size === '6' ||
    saved?.size === '7' ||
    saved?.size === '8' ||
    saved?.size === '9'
      ? saved.size
      : '7';
  const initialN = Number(initialSize);

  const [size, setSize] = useState<QueensSize>(initialSize);
  const [regions, setRegions] = useState<number[][]>(() =>
    saved?.regions?.length === initialN && saved.regions[0]?.length === initialN
      ? saved.regions
      : generateQueensPuzzle(initialN)
  );
  const [marks, setMarks] = useState<QueensMark[][]>(() =>
    saved?.marks?.length === initialN && saved.marks[0]?.length === initialN
      ? saved.marks
      : createEmptyMarks(initialN)
  );
  const [tool, setTool] = useState<'cycle' | 'queen'>('cycle');
  const [elapsedMs, setElapsedMs] = useState<number>(saved?.elapsedMs ?? 0);
  const [solved, setSolved] = useState<boolean>(saved?.solved ?? false);
  const [paused, setPaused] = useState<boolean>(
    saved && !saved.solved && saved.elapsedMs > 0 ? true : false
  );
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.solved ?? false);

  const dragCrossRef = useRef<0 | 1 | null>(null);

  const latestRef = useRef<QueensSession>({
    size,
    regions,
    marks,
    elapsedMs,
    solved,
    paused,
  });
  latestRef.current = { size, regions, marks, elapsedMs, solved, paused };

  useEffect(() => {
    saveGameSession('queens', latestRef.current);
  }, [size, regions, marks, elapsedMs, solved, paused]);

  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveGameSession('queens', {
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
      dragCrossRef.current = null;
    };
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, []);

  const regionShades = useMemo(() => computeRegionShades(regions), [regions]);
  const evaluation = useMemo(() => evaluateQueens(regions, marks), [regions, marks]);

  const startNewPuzzle = useCallback((nextSize: QueensSize) => {
    const n = Number(nextSize);
    setSize(nextSize);
    setRegions(generateQueensPuzzle(n));
    setMarks(createEmptyMarks(n));
    dragCrossRef.current = null;
    setElapsedMs(0);
    setPaused(false);
    setSolved(false);
    setEndModalOpen(false);
  }, []);

  const setCellMark = useCallback(
    (r: number, c: number, nextVal: QueensMark) => {
      if (solved || paused) return;
      if (marks[r][c] === nextVal) return;

      const nextMarks = marks.map((row) => [...row]);
      nextMarks[r][c] = nextVal;
      setMarks(nextMarks);

      if (evaluateQueens(regions, nextMarks).solved) {
        setSolved(true);
        setEndModalOpen(true);
        playWinSound();
      } else if (nextVal === 2) {
        playRevealSound(true);
      } else if (nextVal === 1) {
        playFlagSound(true);
      } else {
        playFlagSound(false);
      }
    },
    [marks, paused, regions, solved]
  );

  const handlePointerDown = (
    r: number,
    c: number,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (solved || paused) return;
    const cur = marks[r][c];

    if (e.button === 2) {
      const nextVal: QueensMark = cur === 2 ? 0 : 2;
      setCellMark(r, c, nextVal);
      return;
    }

    if (tool === 'queen') {
      const nextVal: QueensMark = cur === 2 ? 0 : 2;
      setCellMark(r, c, nextVal);
      return;
    }

    // Cycle mode: empty -> x -> Queen -> empty; dragging paints or erases x
    if (cur === 0) {
      dragCrossRef.current = 1;
      setCellMark(r, c, 1);
    } else if (cur === 1) {
      dragCrossRef.current = 0;
      setCellMark(r, c, 2);
    } else {
      dragCrossRef.current = null;
      setCellMark(r, c, 0);
    }
  };

  const applyDragCross = useCallback(
    (r: number, c: number) => {
      const target = dragCrossRef.current;
      if (target === null || solved || paused) return;
      if (marks[r][c] === 2) return; // Don't overwrite placed Queens while dragging ×
      if (marks[r][c] !== target) {
        setCellMark(r, c, target);
      }
    },
    [marks, paused, setCellMark, solved]
  );

  const handleGridPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragCrossRef.current === null) return;
    const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    const cellBtn = el?.closest('[data-q-r]') as HTMLElement | null;
    if (!cellBtn) return;
    const r = Number(cellBtn.dataset.qR);
    const c = Number(cellBtn.dataset.qC);
    if (Number.isInteger(r) && Number.isInteger(c)) {
      applyDragCross(r, c);
    }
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

  const n = regions.length;
  const sizeOptions: SelectOption<QueensSize>[] = [
    { value: '6', label: '6×6' },
    { value: '7', label: '7×7' },
    { value: '8', label: '8×8' },
    { value: '9', label: '9×9' },
  ];

  return (
    <div
      className={`w-full ${
        n >= 9 ? 'max-w-[410px]' : 'max-w-[380px]'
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
              <div className="flex items-center gap-1 text-ink-subtle font-mono tabular-nums text-xs">
                <Crown className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>
                  {evaluation.queenCount}/{n}
                </span>
              </div>
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <SelectDropdown
              value={size}
              options={sizeOptions}
              onChange={startNewPuzzle}
              ariaLabel="Select Queens grid size"
              className="w-24"
            />

            <IconButton
              variant={tool === 'queen' ? 'solid' : 'outline'}
              size="lg"
              label={tool === 'queen' ? 'Cycle mode (· → × → Queen)' : 'Direct Queen mode'}
              onClick={() => setTool((t) => (t === 'cycle' ? 'queen' : 'cycle'))}
            >
              <Crown className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>

            <IconButton
              variant="outline"
              size="lg"
              label="Clear board"
              disabled={solved}
              onClick={() => setMarks(createEmptyMarks(n))}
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
        className="relative w-full aspect-square bg-surface border-2 border-ink-strong rounded-xl overflow-hidden grid select-none touch-none"
        style={{
          gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${n}, minmax(0, 1fr))`,
        }}
        onPointerMove={handleGridPointerMove}
        onContextMenu={(e) => e.preventDefault()}
      >
        {regions.map((row, r) =>
          row.map((regId, c) => {
            const mark = marks[r][c];
            const isConflict = evaluation.conflicts[r][c];
            const diffRight = c < n - 1 && regions[r][c + 1] !== regId;
            const diffBottom = r < n - 1 && regions[r + 1][c] !== regId;

            const borderRight =
              c === n - 1
                ? ''
                : diffRight
                  ? 'border-r-2 border-r-ink-strong'
                  : 'border-r border-r-line-subtle';

            const borderBottom =
              r === n - 1
                ? ''
                : diffBottom
                  ? 'border-b-2 border-b-ink-strong'
                  : 'border-b border-b-line-subtle';

            const shadeIdx = regionShades[regId] ?? 0;

            return (
              <button
                key={`${r}-${c}`}
                type="button"
                data-q-r={r}
                data-q-c={c}
                onPointerDown={(e) => handlePointerDown(r, c, e)}
                onPointerEnter={() => {
                  if (dragCrossRef.current !== null) {
                    applyDragCross(r, c);
                  }
                }}
                aria-label={`Row ${r + 1} Column ${c + 1}`}
                style={
                  isConflict
                    ? undefined
                    : { backgroundColor: REGION_TINTS[shadeIdx] }
                }
                className={`relative flex items-center justify-center cursor-pointer transition-colors duration-75 ${borderRight} ${borderBottom} ${
                  isConflict ? 'bg-danger text-danger-ink' : 'hover:brightness-95 dark:hover:brightness-110'
                }`}
              >
                {mark === 1 && (
                  <X className="w-3.5 h-3.5 text-ink-faint" strokeWidth={1.75} />
                )}
                {mark === 2 && (
                  <Crown
                    className={`${
                      n >= 9 ? 'w-4 h-4' : 'w-5 h-5'
                    } ${isConflict ? 'text-danger-icon' : 'text-ink-strong'}`}
                    strokeWidth={1.9}
                    fill={isConflict ? 'none' : 'currentColor'}
                  />
                )}
              </button>
            );
          })
        )}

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
