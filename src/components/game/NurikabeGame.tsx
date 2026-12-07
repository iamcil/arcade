import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircleDot, Eraser, Pause, Play, RotateCcw, Square, Timer } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playFlagSound, playRevealSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { SelectDropdown, type SelectOption } from '../ui/SelectDropdown';
import { GameEndModal } from './GameEndModal';
import { formatTimeShort } from './MinesweeperGame';

interface NurikabeGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

type NurikabeSize = '5' | '7' | '9' | '11';
// 0 = unmarked, 1 = sea (black), 2 = island dot (helper)
type NurikabeMark = 0 | 1 | 2;

interface NurikabeSession {
  size: NurikabeSize;
  clues: (number | null)[][];
  marks: NurikabeMark[][];
  elapsedMs: number;
  solved: boolean;
  paused: boolean;
}

function getWhiteComponents(sea: boolean[][]): Array<Array<[number, number]>> {
  const n = sea.length;
  const vis = Array.from({ length: n }, () => Array(n).fill(false));
  const comps: Array<Array<[number, number]>> = [];

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (sea[r][c] || vis[r][c]) continue;
      const comp: Array<[number, number]> = [];
      const q: Array<[number, number]> = [[r, c]];
      vis[r][c] = true;
      while (q.length > 0) {
        const [cr, cc] = q.shift()!;
        comp.push([cr, cc]);
        for (const [dr, dc] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ]) {
          const nr = cr + dr;
          const nc = cc + dc;
          if (
            nr >= 0 &&
            nr < n &&
            nc >= 0 &&
            nc < n &&
            !sea[nr][nc] &&
            !vis[nr][nc]
          ) {
            vis[nr][nc] = true;
            q.push([nr, nc]);
          }
        }
      }
      comps.push(comp);
    }
  }
  return comps;
}

function evaluateNurikabe(clues: (number | null)[][], marks: NurikabeMark[][]): {
  pools: boolean[][];
  islandsValid: boolean;
  seaConnected: boolean;
  solved: boolean;
} {
  const n = clues.length;
  const isSea = marks.map((row) => row.map((m) => m === 1));
  const pools = Array.from({ length: n }, () => Array(n).fill(false));
  let hasPool = false;

  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      if (isSea[r][c] && isSea[r + 1][c] && isSea[r][c + 1] && isSea[r + 1][c + 1]) {
        hasPool = true;
        pools[r][c] = true;
        pools[r + 1][c] = true;
        pools[r][c + 1] = true;
        pools[r + 1][c + 1] = true;
      }
    }
  }

  // Check sea connectivity
  let seaTotal = 0;
  let seaStart: [number, number] | null = null;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (isSea[r][c]) {
        seaTotal++;
        if (!seaStart) seaStart = [r, c];
      }
    }
  }

  let seaConnected = false;
  if (seaStart) {
    const vis = Array.from({ length: n }, () => Array(n).fill(false));
    const q: Array<[number, number]> = [seaStart];
    vis[seaStart[0]][seaStart[1]] = true;
    let seen = 0;
    while (q.length > 0) {
      const [r, c] = q.shift()!;
      seen++;
      for (const [dr, dc] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < n && nc >= 0 && nc < n && isSea[nr][nc] && !vis[nr][nc]) {
          vis[nr][nc] = true;
          q.push([nr, nc]);
        }
      }
    }
    seaConnected = seen === seaTotal;
  }

  // Check every white island has exactly 1 clue equal to its area
  const whiteComps = getWhiteComponents(isSea);
  const islandsValid =
    whiteComps.length > 0 &&
    whiteComps.every((comp) => {
      const clueVals = comp
        .map(([r, c]) => clues[r][c])
        .filter((v): v is number => v !== null);
      return clueVals.length === 1 && clueVals[0] === comp.length;
    });

  return {
    pools,
    islandsValid,
    seaConnected,
    solved: !hasPool && seaConnected && islandsValid,
  };
}

function buildFallbackNurikabe(n: number): (number | null)[][] {
  const clues: (number | null)[][] = Array.from({ length: n }, () =>
    Array<number | null>(n).fill(null)
  );
  if (n === 5) {
    clues[0][0] = 2;
    clues[0][4] = 2;
    clues[2][0] = 3;
    clues[2][4] = 3;
    return clues;
  }
  if (n === 7) {
    clues[0][0] = 2;
    clues[0][3] = 2;
    clues[0][6] = 1;
    clues[2][0] = 3;
    clues[2][3] = 3;
    clues[2][6] = 3;
    clues[5][0] = 2;
    clues[5][3] = 2;
    clues[5][6] = 3;
    return clues;
  }
  if (n === 9) {
    // Verified 9x9 pattern
    clues[0][0] = 2;
    clues[0][3] = 2;
    clues[0][6] = 3;
    clues[2][0] = 3;
    clues[2][3] = 3;
    clues[2][6] = 3;
    clues[3][5] = 1;
    clues[5][0] = 2;
    clues[5][3] = 2;
    clues[5][6] = 3;
    clues[7][0] = 2;
    clues[7][3] = 2;
    clues[7][6] = 2;
    return clues;
  }
  // Verified 11x11 pattern
  clues[0][0] = 3;
  clues[0][4] = 3;
  clues[0][8] = 3;
  clues[2][1] = 2;
  clues[2][4] = 3;
  clues[2][8] = 3;
  clues[4][0] = 3;
  clues[4][4] = 3;
  clues[4][8] = 2;
  clues[6][1] = 2;
  clues[6][4] = 3;
  clues[6][8] = 3;
  clues[8][0] = 3;
  clues[8][4] = 3;
  clues[8][8] = 2;
  clues[10][0] = 3;
  clues[10][4] = 3;
  clues[10][8] = 3;
  return clues;
}

function generateNurikabe(n: number): (number | null)[][] {
  let bestClues: (number | null)[][] | null = null;
  let bestScore = -Infinity;
  const maxAttempts = n >= 11 ? 24 : 60;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const sea = Array.from({ length: n }, () => Array(n).fill(false));
    const sr = Math.floor(Math.random() * n);
    const sc = Math.floor(Math.random() * n);
    sea[sr][sc] = true;
    let seaCount = 1;

    const wouldCreate2x2 = (r: number, c: number): boolean => {
      sea[r][c] = true;
      let hit = false;
      for (const [dr, dc] of [
        [-1, -1],
        [-1, 0],
        [0, -1],
        [0, 0],
      ]) {
        const br = r + dr;
        const bc = c + dc;
        if (br < 0 || br + 1 >= n || bc < 0 || bc + 1 >= n) continue;
        if (
          sea[br][bc] &&
          sea[br + 1][bc] &&
          sea[br][bc + 1] &&
          sea[br + 1][bc + 1]
        ) {
          hit = true;
          break;
        }
      }
      sea[r][c] = false;
      return hit;
    };

    const targetSea = Math.floor(n * n * 0.53);

    for (let step = 0; step < n * n * 2; step++) {
      const comps = getWhiteComponents(sea);
      const maxSize = Math.max(...comps.map((c) => c.length));
      if (seaCount >= targetSea && maxSize <= 7) break;

      // Map each cell to its white component size to prefer splitting big islands
      const compSize = Array.from({ length: n }, () => Array(n).fill(0));
      for (const comp of comps) {
        for (const [r, c] of comp) compSize[r][c] = comp.length;
      }

      const candidates: Array<{ r: number; c: number; weight: number }> = [];
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (sea[r][c]) continue;
          const touchesSea = [
            [-1, 0],
            [1, 0],
            [0, -1],
            [0, 1],
          ].some(([dr, dc]) => {
            const nr = r + dr;
            const nc = c + dc;
            return nr >= 0 && nr < n && nc >= 0 && nc < n && sea[nr][nc];
          });
          if (!touchesSea) continue;
          if (wouldCreate2x2(r, c)) continue;
          candidates.push({
            r,
            c,
            weight: compSize[r][c] > 6 ? 6 : compSize[r][c] >= 3 ? 3 : 1,
          });
        }
      }

      if (candidates.length === 0) break;
      const totalWeight = candidates.reduce((s, item) => s + item.weight, 0);
      let roll = Math.random() * totalWeight;
      let chosen = candidates[candidates.length - 1];
      for (const item of candidates) {
        roll -= item.weight;
        if (roll <= 0) {
          chosen = item;
          break;
        }
      }
      sea[chosen.r][chosen.c] = true;
      seaCount++;
    }

    const finalComps = getWhiteComponents(sea);
    if (finalComps.length < 3) continue;
    const clues: (number | null)[][] = Array.from({ length: n }, () =>
      Array<number | null>(n).fill(null)
    );
    for (const comp of finalComps) {
      const [cr, cc] = comp[Math.floor(Math.random() * comp.length)];
      clues[cr][cc] = comp.length;
    }

    // Verify the constructed sea grid strictly solves the generated clues
    const seaMarks: NurikabeMark[][] = sea.map((row) =>
      row.map((isSeaCell) => (isSeaCell ? 1 : 0))
    );
    if (!evaluateNurikabe(clues, seaMarks).solved) continue;

    const ones = finalComps.filter((c) => c.length === 1).length;
    const tooBig = finalComps.filter((c) => c.length > 9).length;
    const score = finalComps.length * 4 - ones * 3 - tooBig * 10;

    if (score > bestScore) {
      bestScore = score;
      bestClues = clues;
    }
  }

  return bestClues ?? buildFallbackNurikabe(n);
}

function createEmptyMarks(n: number): NurikabeMark[][] {
  return Array.from({ length: n }, () => Array<NurikabeMark>(n).fill(0));
}

export function NurikabeGame({ hideStats, fullscreen }: NurikabeGameProps) {
  const saved = useRef(loadGameSession<NurikabeSession>('nurikabe')).current;

  const initialSize: NurikabeSize =
    saved?.size === '5' ||
    saved?.size === '7' ||
    saved?.size === '9' ||
    saved?.size === '11'
      ? saved.size
      : '5';
  const initialN = Number(initialSize);

  const [size, setSize] = useState<NurikabeSize>(initialSize);
  const [clues, setClues] = useState<(number | null)[][]>(() =>
    saved?.clues?.length === initialN ? saved.clues : generateNurikabe(initialN)
  );
  const [marks, setMarks] = useState<NurikabeMark[][]>(() =>
    saved?.marks?.length === initialN && saved.marks[0]?.length === initialN
      ? saved.marks
      : createEmptyMarks(initialN)
  );
  const [tool, setTool] = useState<'sea' | 'dot'>('sea');
  const [elapsedMs, setElapsedMs] = useState<number>(saved?.elapsedMs ?? 0);
  const [solved, setSolved] = useState<boolean>(saved?.solved ?? false);
  const [paused, setPaused] = useState<boolean>(
    saved && !saved.solved && saved.elapsedMs > 0 ? true : false
  );
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.solved ?? false);

  const dragMarkRef = useRef<NurikabeMark | null>(null);
  const latestRef = useRef<NurikabeSession>({
    size,
    clues,
    marks,
    elapsedMs,
    solved,
    paused,
  });
  latestRef.current = { size, clues, marks, elapsedMs, solved, paused };

  useEffect(() => {
    saveGameSession('nurikabe', latestRef.current);
  }, [size, clues, marks, elapsedMs, solved, paused]);

  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveGameSession('nurikabe', {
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
      dragMarkRef.current = null;
    };
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, []);

  const evaluation = useMemo(() => evaluateNurikabe(clues, marks), [clues, marks]);

  const startNewPuzzle = useCallback((nextSize: NurikabeSize) => {
    const n = Number(nextSize);
    setSize(nextSize);
    setClues(generateNurikabe(n));
    setMarks(createEmptyMarks(n));
    setElapsedMs(0);
    setPaused(false);
    setSolved(false);
    setEndModalOpen(false);
  }, []);

  const applyMark = useCallback(
    (r: number, c: number, mark: NurikabeMark) => {
      if (solved || paused || clues[r][c] !== null) return;
      setMarks((prev) => {
        if (prev[r][c] === mark) return prev;
        const next = prev.map((row) => [...row]);
        next[r][c] = mark;
        if (evaluateNurikabe(clues, next).solved) {
          setSolved(true);
          setEndModalOpen(true);
          playWinSound();
        } else if (mark === 1) {
          playRevealSound(false);
        } else {
          playFlagSound(mark === 2);
        }
        return next;
      });
    },
    [clues, paused, solved]
  );

  const handlePointerDown = (
    r: number,
    c: number,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (solved || paused || clues[r][c] !== null) return;
    e.preventDefault();
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const isRight = e.button === 2;
    const desired: NurikabeMark =
      isRight || tool === 'dot'
        ? marks[r][c] === 2
          ? 0
          : 2
        : marks[r][c] === 1
          ? 0
          : 1;
    dragMarkRef.current = desired;
    applyMark(r, c, desired);
  };

  const handleGridPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragMarkRef.current === null || solved || paused) return;
    const target = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>('[data-cell-r][data-cell-c]');
    if (!target) return;
    const r = Number(target.dataset.cellR);
    const c = Number(target.dataset.cellC);
    if (!Number.isNaN(r) && !Number.isNaN(c)) {
      applyMark(r, c, dragMarkRef.current);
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

  const n = Number(size);
  const sizeOptions: SelectOption<NurikabeSize>[] = [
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
              {evaluation.islandsValid && !evaluation.seaConnected && !solved && (
                <span className="text-xs text-danger-icon font-medium">
                  Connect sea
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
              ariaLabel="Select Nurikabe grid size"
              className="w-24"
            />

            <IconButton
              variant={tool === 'dot' ? 'solid' : 'outline'}
              size="lg"
              label={tool === 'dot' ? 'Shade sea mode' : 'Island dot mode'}
              onClick={() => setTool((t) => (t === 'sea' ? 'dot' : 'sea'))}
            >
              {tool === 'dot' ? (
                <CircleDot className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Square className="h-4 w-4" strokeWidth={1.75} />
              )}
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
        className="relative w-full aspect-square bg-surface border border-line-strong rounded-xl overflow-hidden grid select-none touch-none"
        style={{
          gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(${n}, minmax(0, 1fr))`,
        }}
        onPointerMove={handleGridPointerMove}
        onContextMenu={(e) => e.preventDefault()}
      >
        {clues.map((row, r) =>
          row.map((clue, c) => {
            const mark = marks[r][c];
            const isPool = evaluation.pools[r][c];
            const borderClasses = `${c < n - 1 ? 'border-r border-r-line-subtle' : ''} ${
              r < n - 1 ? 'border-b border-b-line-subtle' : ''
            }`;

            if (clue !== null) {
              return (
                <div
                  key={`${r}-${c}`}
                  className={`${borderClasses} bg-surface flex items-center justify-center font-mono tabular-nums font-bold text-ink-strong ${
                    n >= 11
                      ? 'text-xs sm:text-sm'
                      : n === 9
                        ? 'text-base'
                        : 'text-lg sm:text-xl'
                  }`}
                >
                  {clue}
                </div>
              );
            }

            return (
              <button
                key={`${r}-${c}`}
                type="button"
                data-cell-r={r}
                data-cell-c={c}
                onPointerDown={(e) => handlePointerDown(r, c, e)}
                onPointerEnter={() => {
                  if (dragMarkRef.current !== null) {
                    applyMark(r, c, dragMarkRef.current);
                  }
                }}
                aria-label={`Cell ${r + 1},${c + 1}`}
                className={`${borderClasses} flex items-center justify-center cursor-pointer transition-colors duration-75 ${
                  isPool
                    ? 'bg-danger text-danger-ink'
                    : mark === 1
                      ? 'bg-accent text-accent-fg'
                      : 'bg-surface hover:bg-hover text-ink-subtle'
                }`}
              >
                {mark === 2 && (
                  <span className="w-2 h-2 rounded-full bg-ink-subtle pointer-events-none" />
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
