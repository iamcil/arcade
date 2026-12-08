import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Circle, Eraser, Pause, Play, RotateCcw, Square, Timer } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playFlagSound, playRevealSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { SelectDropdown, type SelectOption } from '../ui/SelectDropdown';
import { GameEndModal } from './GameEndModal';
import { formatTimeShort } from './MinesweeperGame';

interface HitoriGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

type HitoriSize = '5' | '7' | '9' | '11';
// 0 = neutral, 1 = shaded, 2 = circled safe
type HitoriMark = 0 | 1 | 2;

interface HitoriSession {
  size: HitoriSize;
  clues: number[][];
  marks: HitoriMark[][];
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

function areUnshadedConnected(shaded: boolean[][]): boolean {
  const n = shaded.length;
  let totalUnshaded = 0;
  let start: [number, number] | null = null;

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!shaded[r][c]) {
        totalUnshaded++;
        if (!start) start = [r, c];
      }
    }
  }
  if (!start) return false;

  const visited = Array.from({ length: n }, () => Array(n).fill(false));
  const queue: Array<[number, number]> = [start];
  visited[start[0]][start[1]] = true;
  let seen = 0;

  while (queue.length > 0) {
    const [r, c] = queue.shift()!;
    seen++;
    for (const [dr, dc] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const nr = r + dr;
      const nc = c + dc;
      if (
        nr >= 0 &&
        nr < n &&
        nc >= 0 &&
        nc < n &&
        !shaded[nr][nc] &&
        !visited[nr][nc]
      ) {
        visited[nr][nc] = true;
        queue.push([nr, nc]);
      }
    }
  }

  return seen === totalUnshaded;
}

function generateRawHitori(n: number): number[][] {
  const symbols = shuffle(Array.from({ length: n }, (_, i) => i + 1));
  const rowOrder = shuffle(Array.from({ length: n }, (_, i) => i));
  const colOrder = shuffle(Array.from({ length: n }, (_, i) => i));

  const grid: number[][] = Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (_, c) => symbols[(rowOrder[r] + colOrder[c]) % n])
  );

  const shaded: boolean[][] = Array.from({ length: n }, () =>
    Array(n).fill(false)
  );
  const coords = shuffle(
    Array.from({ length: n * n }, (_, idx) => [Math.floor(idx / n), idx % n] as [number, number])
  );

  const targetShaded = Math.floor(n * n * 0.28);
  let shadedCount = 0;

  for (const [r, c] of coords) {
    if (shadedCount >= targetShaded) break;
    const adjShaded = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ].some(([dr, dc]) => {
      const nr = r + dr;
      const nc = c + dc;
      return nr >= 0 && nr < n && nc >= 0 && nc < n && shaded[nr][nc];
    });
    if (adjShaded) continue;

    shaded[r][c] = true;
    if (areUnshadedConnected(shaded)) {
      shadedCount++;
    } else {
      shaded[r][c] = false;
    }
  }

  // Replace each shaded cell with an unshaded duplicate from its row or column
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!shaded[r][c]) continue;
      const candidates: number[] = [];
      for (let i = 0; i < n; i++) {
        if (i !== c && !shaded[r][i]) candidates.push(grid[r][i]);
        if (i !== r && !shaded[i][c]) candidates.push(grid[i][c]);
      }
      if (candidates.length > 0) {
        grid[r][c] = candidates[Math.floor(Math.random() * candidates.length)];
      }
    }
  }

  return grid;
}

function isHitoriUnique(grid: number[][]): boolean {
  const n = grid.length;
  // 0 = unknown, 1 = shaded, 2 = unshaded
  const state = Array.from({ length: n }, () => Array<number>(n).fill(0));
  let sols = 0;
  let nodes = 0;
  const MAX_NODES = 4000;

  const propagate = (st: number[][]): boolean => {
    const q: Array<[number, number]> = [];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (st[r][c] !== 0) q.push([r, c]);
      }
    }
    while (q.length > 0) {
      const [r, c] = q.shift()!;
      const v = st[r][c];
      if (v === 1) {
        for (const [dr, dc] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ]) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= n || nc < 0 || nc >= n) continue;
          if (st[nr][nc] === 1) return false;
          if (st[nr][nc] === 0) {
            st[nr][nc] = 2;
            q.push([nr, nc]);
          }
        }
      } else if (v === 2) {
        const val = grid[r][c];
        for (let i = 0; i < n; i++) {
          if (i !== c && grid[r][i] === val) {
            if (st[r][i] === 2) return false;
            if (st[r][i] === 0) {
              st[r][i] = 1;
              q.push([r, i]);
            }
          }
          if (i !== r && grid[i][c] === val) {
            if (st[i][c] === 2) return false;
            if (st[i][c] === 0) {
              st[i][c] = 1;
              q.push([i, c]);
            }
          }
        }
      }
    }
    return areUnshadedConnected(st.map((row) => row.map((x) => x === 1)));
  };

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      let hasDup = false;
      for (let i = 0; i < n; i++) {
        if (
          (i !== c && grid[r][i] === grid[r][c]) ||
          (i !== r && grid[i][c] === grid[r][c])
        ) {
          hasDup = true;
          break;
        }
      }
      if (!hasDup) state[r][c] = 2;
    }
  }

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n - 2; c++) {
      if (grid[r][c] === grid[r][c + 2]) state[r][c + 1] = 2;
    }
  }
  for (let c = 0; c < n; c++) {
    for (let r = 0; r < n - 2; r++) {
      if (grid[r][c] === grid[r + 2][c]) state[r + 1][c] = 2;
    }
  }

  if (!propagate(state)) return false;

  const dfs = (st: number[][]) => {
    if (sols >= 2 || nodes++ > MAX_NODES) return;
    let ur = -1;
    let uc = -1;
    for (let r = 0; r < n && ur === -1; r++) {
      for (let c = 0; c < n; c++) {
        if (st[r][c] === 0) {
          ur = r;
          uc = c;
          break;
        }
      }
    }
    if (ur === -1) {
      sols++;
      return;
    }
    for (const choice of [2, 1]) {
      const copy = st.map((row) => [...row]);
      copy[ur][uc] = choice;
      if (propagate(copy)) dfs(copy);
      if (sols >= 2 || nodes > MAX_NODES) break;
    }
  };

  dfs(state);
  return nodes <= MAX_NODES && sols === 1;
}

function generateHitori(n: number): number[][] {
  let fallback: number[][] | null = null;
  for (let attempt = 0; attempt < 90; attempt++) {
    const candidate = generateRawHitori(n);
    if (!fallback) fallback = candidate;
    if (isHitoriUnique(candidate)) return candidate;
  }
  return fallback ?? generateRawHitori(n);
}

function createEmptyMarks(n: number): HitoriMark[][] {
  return Array.from({ length: n }, () => Array<HitoriMark>(n).fill(0));
}

function evaluateHitori(clues: number[][], marks: HitoriMark[][]): {
  adjacentConflicts: boolean[][];
  hasDuplicates: boolean;
  isConnected: boolean;
  solved: boolean;
} {
  const n = clues.length;
  const shaded = marks.map((row) => row.map((m) => m === 1));
  const adjacentConflicts = Array.from({ length: n }, () =>
    Array(n).fill(false)
  );
  let hasAdj = false;

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!shaded[r][c]) continue;
      for (const [dr, dc] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < n && nc >= 0 && nc < n && shaded[nr][nc]) {
          adjacentConflicts[r][c] = true;
          hasAdj = true;
        }
      }
    }
  }

  let hasDuplicates = false;
  for (let r = 0; r < n; r++) {
    const seen = new Set<number>();
    for (let c = 0; c < n; c++) {
      if (shaded[r][c]) continue;
      const v = clues[r][c];
      if (seen.has(v)) hasDuplicates = true;
      seen.add(v);
    }
  }

  for (let c = 0; c < n; c++) {
    const seen = new Set<number>();
    for (let r = 0; r < n; r++) {
      if (shaded[r][c]) continue;
      const v = clues[r][c];
      if (seen.has(v)) hasDuplicates = true;
      seen.add(v);
    }
  }

  const isConnected = areUnshadedConnected(shaded);
  return {
    adjacentConflicts,
    hasDuplicates,
    isConnected,
    solved: !hasAdj && !hasDuplicates && isConnected,
  };
}

export function HitoriGame({ hideStats, fullscreen }: HitoriGameProps) {
  const saved = useRef(loadGameSession<HitoriSession>('hitori')).current;

  const initialSize: HitoriSize =
    saved?.size === '5' ||
    saved?.size === '7' ||
    saved?.size === '9' ||
    saved?.size === '11'
      ? saved.size
      : '5';
  const initialN = Number(initialSize);

  const [size, setSize] = useState<HitoriSize>(initialSize);
  const [clues, setClues] = useState<number[][]>(() =>
    saved?.clues?.length === initialN && saved.clues[0]?.length === initialN
      ? saved.clues
      : generateHitori(initialN)
  );
  const [marks, setMarks] = useState<HitoriMark[][]>(() =>
    saved?.marks?.length === initialN && saved.marks[0]?.length === initialN
      ? saved.marks
      : createEmptyMarks(initialN)
  );
  const [tool, setTool] = useState<'shade' | 'safe'>('shade');
  const [elapsedMs, setElapsedMs] = useState<number>(saved?.elapsedMs ?? 0);
  const [solved, setSolved] = useState<boolean>(saved?.solved ?? false);
  const [paused, setPaused] = useState<boolean>(
    saved && !saved.solved && saved.elapsedMs > 0 ? true : false
  );
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.solved ?? false);

  const latestRef = useRef<HitoriSession>({
    size,
    clues,
    marks,
    elapsedMs,
    solved,
    paused,
  });
  latestRef.current = { size, clues, marks, elapsedMs, solved, paused };

  useEffect(() => {
    saveGameSession('hitori', latestRef.current);
  }, [size, clues, marks, elapsedMs, solved, paused]);

  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveGameSession('hitori', {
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

  const evaluation = useMemo(() => evaluateHitori(clues, marks), [clues, marks]);

  const startNewPuzzle = useCallback((nextSize: HitoriSize) => {
    const n = Number(nextSize);
    setSize(nextSize);
    setClues(generateHitori(n));
    setMarks(createEmptyMarks(n));
    setElapsedMs(0);
    setPaused(false);
    setSolved(false);
    setEndModalOpen(false);
  }, []);

  const toggleCell = useCallback(
    (r: number, c: number, rightClick: boolean) => {
      if (solved || paused) return;
      const nextMarks = marks.map((row) => [...row]);
      const cur = nextMarks[r][c];

      if (rightClick || tool === 'safe') {
        nextMarks[r][c] = cur === 2 ? 0 : 2;
        playFlagSound(nextMarks[r][c] === 2);
      } else {
        nextMarks[r][c] = cur === 1 ? 0 : 1;
        playRevealSound(nextMarks[r][c] === 1);
      }

      setMarks(nextMarks);
      if (evaluateHitori(clues, nextMarks).solved) {
        setSolved(true);
        setEndModalOpen(true);
        playWinSound();
      }
    },
    [clues, marks, paused, solved, tool]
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

  const n = Number(size);
  const sizeOptions: SelectOption<HitoriSize>[] = [
    { value: '5', label: '5×5' },
    { value: '7', label: '7×7' },
    { value: '9', label: '9×9' },
    { value: '11', label: '11×11' },
  ];

  return (
    <div
      className={`w-full ${
        n >= 11 ? 'max-w-[420px]' : 'max-w-[380px]'
      } flex flex-col items-center gap-4`}
    >
      {!fullscreen && (
        <div className="w-full flex items-center justify-between gap-3">
          {!hideStats ? (
            <div className="flex items-center gap-2.5 text-ink-strong">
              <Timer className="h-4 w-4 text-ink-subtle" strokeWidth={1.75} />
              <span className="font-mono tabular-nums text-base font-semibold">
                {formatTimeShort(elapsedMs)}
              </span>
              {!evaluation.hasDuplicates && !evaluation.isConnected && !solved && (
                <span className="text-xs text-danger-icon font-medium">
                  Disconnected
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
              ariaLabel="Select Hitori grid size"
              className="w-24"
            />

            <IconButton
              variant={tool === 'safe' ? 'solid' : 'outline'}
              size="lg"
              label={tool === 'safe' ? 'Shade mode' : 'Circle safe mode'}
              onClick={() => setTool((t) => (t === 'shade' ? 'safe' : 'shade'))}
            >
              {tool === 'safe' ? (
                <Circle className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Square className="h-4 w-4" strokeWidth={1.75} />
              )}
            </IconButton>

            <IconButton
              variant="outline"
              size="lg"
              label="Clear shading"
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
        className="relative w-full aspect-square bg-surface border border-line-strong rounded-xl overflow-hidden grid select-none"
        style={{
          gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${n}, minmax(0, 1fr))`,
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {clues.map((row, r) =>
          row.map((num, c) => {
            const mark = marks[r][c];
            const hasConflict = evaluation.adjacentConflicts[r][c];
            return (
              <button
                key={`${r}-${c}`}
                type="button"
                onClick={() => toggleCell(r, c, false)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  toggleCell(r, c, true);
                }}
                className={`relative border-r border-b border-line-subtle flex items-center justify-center font-mono tabular-nums font-bold transition-colors duration-100 cursor-pointer ${
                  n >= 11
                    ? 'text-xs sm:text-sm'
                    : n === 9
                      ? 'text-base'
                      : 'text-lg sm:text-xl'
                } ${
                  hasConflict
                    ? 'bg-danger text-danger-ink'
                    : mark === 1
                      ? 'bg-accent text-accent-fg/40'
                      : 'bg-surface hover:bg-hover text-ink-strong'
                }`}
              >
                {mark === 2 && (
                  <span
                    className={`absolute ${
                      n >= 11 ? 'inset-1' : 'inset-1.5'
                    } rounded-full border border-ink-strong/60 pointer-events-none`}
                    aria-hidden="true"
                  />
                )}
                <span>{num}</span>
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
