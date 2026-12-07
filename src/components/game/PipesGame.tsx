import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Footprints, Pause, Play, RotateCcw, RotateCw, Timer, Undo2 } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playRevealSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { SelectDropdown, type SelectOption } from '../ui/SelectDropdown';
import { GameEndModal } from './GameEndModal';
import { formatTimeShort } from './MinesweeperGame';

interface PipesGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

type PipesSize = '5' | '7' | '9' | '11' | '13';

// Bitmask: 1 = N, 2 = E, 4 = S, 8 = W
const N = 1;
const E = 2;
const S = 4;
const W = 8;

const DIRS: Array<{ dr: number; dc: number; bit: number; opp: number }> = [
  { dr: -1, dc: 0, bit: N, opp: S },
  { dr: 0, dc: 1, bit: E, opp: W },
  { dr: 1, dc: 0, bit: S, opp: N },
  { dr: 0, dc: -1, bit: W, opp: E },
];

interface PipeTile {
  baseMask: number;
  rotation: number; // 0..3 clockwise quarter-turns
}

interface PipesSession {
  size: PipesSize;
  tiles: PipeTile[][];
  moves: number;
  elapsedMs: number;
  solved: boolean;
  paused: boolean;
}

function rotateMask(mask: number, rot: number): number {
  let m = mask;
  const steps = ((rot % 4) + 4) % 4;
  for (let i = 0; i < steps; i++) {
    let next = 0;
    if (m & N) next |= E;
    if (m & E) next |= S;
    if (m & S) next |= W;
    if (m & W) next |= N;
    m = next;
  }
  return m;
}

function popcount(mask: number): number {
  let c = 0;
  for (let i = 0; i < 4; i++) {
    if (mask & (1 << i)) c++;
  }
  return c;
}

function evaluateNetwork(tiles: PipeTile[][]): {
  powered: boolean[][];
  loopCells: boolean[][];
  dangling: boolean;
  solved: boolean;
} {
  const n = tiles.length;
  const mid = Math.floor(n / 2);
  const masks = tiles.map((row) =>
    row.map((t) => rotateMask(t.baseMask, t.rotation))
  );

  const powered = Array.from({ length: n }, () => Array(n).fill(false));
  const loopCells = Array.from({ length: n }, () => Array(n).fill(false));

  // BFS from center source along matched pipe connections
  const parent = new Map<string, string | null>();
  const queue: Array<[number, number]> = [[mid, mid]];
  powered[mid][mid] = true;
  parent.set(`${mid},${mid}`, null);

  let hasLoop = false;

  while (queue.length > 0) {
    const [r, c] = queue.shift()!;
    const key = `${r},${c}`;
    const myParent = parent.get(key);

    for (const d of DIRS) {
      const nr = r + d.dr;
      const nc = c + d.dc;
      if (nr < 0 || nr >= n || nc < 0 || nc >= n) continue;
      if (!(masks[r][c] & d.bit) || !(masks[nr][nc] & d.opp)) continue;

      const nKey = `${nr},${nc}`;
      if (!powered[nr][nc]) {
        powered[nr][nc] = true;
        parent.set(nKey, key);
        queue.push([nr, nc]);
      } else if (myParent !== nKey) {
        hasLoop = true;
        loopCells[r][c] = true;
        loopCells[nr][nc] = true;
      }
    }
  }

  // Check if any tile has an unmatched / dangling opening or isn't powered
  let dangling = false;
  let allPowered = true;

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!powered[r][c]) allPowered = false;
      const m = masks[r][c];
      for (const d of DIRS) {
        if (!(m & d.bit)) continue;
        const nr = r + d.dr;
        const nc = c + d.dc;
        if (nr < 0 || nr >= n || nc < 0 || nc >= n || !(masks[nr][nc] & d.opp)) {
          dangling = true;
        }
      }
    }
  }

  return {
    powered,
    loopCells,
    dangling,
    solved: allPowered && !dangling && !hasLoop,
  };
}

function generatePipesPuzzle(n: number): PipeTile[][] {
  const masks: number[][] = Array.from({ length: n }, () => Array(n).fill(0));
  const visited: boolean[][] = Array.from({ length: n }, () => Array(n).fill(false));
  const mid = Math.floor(n / 2);

  visited[mid][mid] = true;
  const active: Array<[number, number]> = [[mid, mid]];

  while (active.length > 0) {
    // Mix DFS (last) and Prim (random) to get varied branches without long boring lines
    const pickIdx =
      Math.random() < 0.65 ? active.length - 1 : Math.floor(Math.random() * active.length);
    const [r, c] = active[pickIdx];

    const candidates = DIRS.filter((d) => {
      const nr = r + d.dr;
      const nc = c + d.dc;
      return nr >= 0 && nr < n && nc >= 0 && nc < n && !visited[nr][nc];
    });

    if (candidates.length === 0) {
      active.splice(pickIdx, 1);
      continue;
    }

    // Prefer keeping degree <= 3 so we avoid invariant 4-way crosses when possible
    const nonCross =
      popcount(masks[r][c]) >= 3
        ? []
        : candidates;

    if (nonCross.length === 0 && active.some(([ar, ac]) =>
      popcount(masks[ar][ac]) < 3 &&
      DIRS.some((d) => {
        const nr = ar + d.dr;
        const nc = ac + d.dc;
        return nr >= 0 && nr < n && nc >= 0 && nc < n && !visited[nr][nc];
      })
    )) {
      active.splice(pickIdx, 1);
      continue;
    }

    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    const nr = r + chosen.dr;
    const nc = c + chosen.dc;

    masks[r][c] |= chosen.bit;
    masks[nr][nc] |= chosen.opp;
    visited[nr][nc] = true;
    active.push([nr, nc]);
  }

  const tiles: PipeTile[][] = masks.map((row) =>
    row.map((baseMask) => ({
      baseMask,
      rotation: Math.floor(Math.random() * 4),
    }))
  );

  // Ensure puzzle doesn't start solved
  if (evaluateNetwork(tiles).solved) {
    outer: for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (tiles[r][c].baseMask !== 15) {
          tiles[r][c].rotation = (tiles[r][c].rotation + 1) % 4;
          if (!evaluateNetwork(tiles).solved) break outer;
        }
      }
    }
  }

  return tiles;
}

export function PipesGame({ hideStats, fullscreen }: PipesGameProps) {
  const saved = useRef(loadGameSession<PipesSession>('pipes')).current;

  const initialSize: PipesSize =
    saved?.size === '5' ||
    saved?.size === '7' ||
    saved?.size === '9' ||
    saved?.size === '11' ||
    saved?.size === '13'
      ? saved.size
      : '5';
  const initialN = Number(initialSize);

  const [size, setSize] = useState<PipesSize>(initialSize);
  const [tiles, setTiles] = useState<PipeTile[][]>(() =>
    saved?.tiles?.length === initialN && saved.tiles[0]?.length === initialN
      ? saved.tiles
      : generatePipesPuzzle(initialN)
  );
  const [moves, setMoves] = useState<number>(saved?.moves ?? 0);
  const [elapsedMs, setElapsedMs] = useState<number>(saved?.elapsedMs ?? 0);
  const [solved, setSolved] = useState<boolean>(saved?.solved ?? false);
  const [paused, setPaused] = useState<boolean>(
    saved && !saved.solved && saved.moves > 0 ? true : false
  );
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.solved ?? false);
  const [rotateDir, setRotateDir] = useState<'cw' | 'ccw'>('cw');

  const latestRef = useRef<PipesSession>({
    size,
    tiles,
    moves,
    elapsedMs,
    solved,
    paused,
  });
  latestRef.current = { size, tiles, moves, elapsedMs, solved, paused };

  useEffect(() => {
    saveGameSession('pipes', latestRef.current);
  }, [size, tiles, moves, elapsedMs, solved, paused]);

  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveGameSession('pipes', {
        ...cur,
        paused: !cur.solved && cur.moves > 0 ? true : cur.paused,
      });
    };
  }, []);

  useEffect(() => {
    if (solved || paused || moves === 0) return;
    const interval = window.setInterval(() => {
      setElapsedMs((prev) => prev + 1000);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [solved, paused, moves]);

  const network = useMemo(() => evaluateNetwork(tiles), [tiles]);

  const startNewPuzzle = useCallback((nextSize: PipesSize) => {
    setSize(nextSize);
    setTiles(generatePipesPuzzle(Number(nextSize)));
    setMoves(0);
    setElapsedMs(0);
    setPaused(false);
    setSolved(false);
    setEndModalOpen(false);
  }, []);

  const rotateTile = useCallback(
    (r: number, c: number, delta: number) => {
      if (solved || paused) return;
      const nextTiles = tiles.map((row, ri) =>
        ri === r
          ? row.map((tile, ci) =>
              ci === c
                ? { ...tile, rotation: (tile.rotation + delta + 4) % 4 }
                : tile
            )
          : row
      );
      setTiles(nextTiles);
      setMoves((m) => m + 1);

      const check = evaluateNetwork(nextTiles);
      if (check.solved) {
        setSolved(true);
        setEndModalOpen(true);
        playWinSound();
      } else {
        playRevealSound(false);
      }
    },
    [paused, solved, tiles]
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
        if (!solved && moves > 0) {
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
  }, [endModalOpen, moves, paused, size, solved, startNewPuzzle]);

  const n = Number(size);
  const mid = Math.floor(n / 2);

  const sizeOptions: SelectOption<PipesSize>[] = [
    { value: '5', label: '5×5' },
    { value: '7', label: '7×7' },
    { value: '9', label: '9×9' },
    { value: '11', label: '11×11' },
    { value: '13', label: '13×13' },
  ];

  return (
    <div
      className={`w-full ${
        n >= 13 ? 'max-w-[440px]' : n >= 11 ? 'max-w-[410px]' : 'max-w-[380px]'
      } flex flex-col items-center gap-4`}
    >
      {!fullscreen && (
        <div className="w-full flex items-center justify-between gap-3">
          {!hideStats ? (
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5 text-ink-strong">
                <Footprints className="h-4 w-4 text-ink-subtle" strokeWidth={1.75} />
                <span className="font-mono tabular-nums text-base font-semibold">
                  {moves}
                </span>
              </div>
              <div className="h-4 w-px bg-line-subtle" aria-hidden="true" />
              <div className="flex items-center gap-1.5 text-ink-strong">
                <Timer className="h-4 w-4 text-ink-subtle" strokeWidth={1.75} />
                <span className="font-mono tabular-nums text-base font-semibold">
                  {formatTimeShort(elapsedMs)}
                </span>
              </div>
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-1.5 sm:gap-2">
            <SelectDropdown
              value={size}
              options={sizeOptions}
              onChange={startNewPuzzle}
              ariaLabel="Select Pipes grid size"
              className="w-20 sm:w-24"
            />

            <IconButton
              variant={rotateDir === 'ccw' ? 'solid' : 'outline'}
              size="lg"
              label={
                rotateDir === 'ccw'
                  ? 'Clockwise tap mode'
                  : 'Counter-clockwise tap mode'
              }
              onClick={() =>
                setRotateDir((d) => (d === 'cw' ? 'ccw' : 'cw'))
              }
            >
              {rotateDir === 'ccw' ? (
                <Undo2 className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <RotateCw className="h-4 w-4" strokeWidth={1.75} />
              )}
            </IconButton>

            {moves > 0 && !solved && (
              <IconButton
                variant="outline"
                size="lg"
                label={paused ? 'Resume' : 'Pause'}
                onClick={() => setPaused((p) => !p)}
              >
                {paused ? (
                  <Play className="h-4 w-4" strokeWidth={1.75} />
                ) : (
                  <Pause className="h-4 w-4" strokeWidth={1.75} />
                )}
              </IconButton>
            )}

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
        {tiles.map((row, r) =>
          row.map((tile, c) => {
            const isCenter = r === mid && c === mid;
            const isPowered = network.powered[r][c];
            const isLoop = network.loopCells[r][c];
            const isCap = popcount(tile.baseMask) === 1;
            const borderClasses = `${c < n - 1 ? 'border-r border-r-line-subtle' : ''} ${
              r < n - 1 ? 'border-b border-b-line-subtle' : ''
            }`;

            return (
              <button
                key={`${r}-${c}`}
                type="button"
                onClick={() => rotateTile(r, c, rotateDir === 'ccw' ? -1 : 1)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  rotateTile(r, c, -1);
                }}
                aria-label={`Pipe tile ${r + 1},${c + 1}`}
                className={`relative flex items-center justify-center cursor-pointer touch-manipulation transition-colors duration-100 ${borderClasses} ${
                  isLoop
                    ? 'bg-danger text-danger-icon'
                    : isPowered
                      ? 'bg-subtle/35 text-ink-strong hover:bg-hover'
                      : 'bg-surface text-ink-faint/55 hover:bg-hover hover:text-ink-muted'
                }`}
              >
                <svg
                  viewBox="0 0 40 40"
                  className="w-full h-full transition-transform duration-150"
                  style={{ transform: `rotate(${tile.rotation * 90}deg)` }}
                >
                  {Boolean(tile.baseMask & N) && (
                    <line
                      x1="20"
                      y1="20"
                      x2="20"
                      y2="0"
                      stroke="currentColor"
                      strokeWidth="3.25"
                      strokeLinecap="square"
                    />
                  )}
                  {Boolean(tile.baseMask & E) && (
                    <line
                      x1="20"
                      y1="20"
                      x2="40"
                      y2="20"
                      stroke="currentColor"
                      strokeWidth="3.25"
                      strokeLinecap="square"
                    />
                  )}
                  {Boolean(tile.baseMask & S) && (
                    <line
                      x1="20"
                      y1="20"
                      x2="20"
                      y2="40"
                      stroke="currentColor"
                      strokeWidth="3.25"
                      strokeLinecap="square"
                    />
                  )}
                  {Boolean(tile.baseMask & W) && (
                    <line
                      x1="20"
                      y1="20"
                      x2="0"
                      y2="20"
                      stroke="currentColor"
                      strokeWidth="3.25"
                      strokeLinecap="square"
                    />
                  )}

                  {isCenter ? (
                    <>
                      <circle
                        cx="20"
                        cy="20"
                        r="7"
                        style={{ fill: 'var(--bg-surface)' }}
                        stroke="currentColor"
                        strokeWidth="2.5"
                      />
                      <circle cx="20" cy="20" r="3" fill="currentColor" />
                    </>
                  ) : isCap ? (
                    <circle
                      cx="20"
                      cy="20"
                      r="4.5"
                      style={{ fill: 'var(--bg-surface)' }}
                      stroke="currentColor"
                      strokeWidth="2.5"
                    />
                  ) : (
                    <circle cx="20" cy="20" r="1.6" fill="currentColor" />
                  )}
                </svg>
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
        title="Connected"
        metric={`${moves} · ${formatTimeShort(elapsedMs)}`}
        onClose={() => setEndModalOpen(false)}
        onRestart={() => startNewPuzzle(size)}
      />
    </div>
  );
}
