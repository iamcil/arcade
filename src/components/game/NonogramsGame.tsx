import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Pause, Play, RotateCcw, Square, Timer, X } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playFlagSound, playRevealSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { SelectDropdown, type SelectOption } from '../ui/SelectDropdown';
import { GameEndModal } from './GameEndModal';
import { formatTimeShort } from './MinesweeperGame';

interface NonogramsGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

type NonogramSize = '5' | '10' | '15' | '20';
// 0 = empty, 1 = filled, 2 = cross
type CellMark = 0 | 1 | 2;

interface NonogramSession {
  size: NonogramSize;
  rowClues: number[][];
  colClues: number[][];
  board: CellMark[][];
  elapsedMs: number;
  solved: boolean;
  paused: boolean;
}

function computeLineClues(line: boolean[]): number[] {
  const clues: number[] = [];
  let run = 0;
  for (const cell of line) {
    if (cell) {
      run++;
    } else if (run > 0) {
      clues.push(run);
      run = 0;
    }
  }
  if (run > 0) clues.push(run);
  return clues.length > 0 ? clues : [0];
}

function cluesEqual(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function solveNonogramLine(line: number[], clues: number[]): number[] | null {
  const len = line.length;
  if (clues.length === 1 && clues[0] === 0) {
    for (let i = 0; i < len; i++) {
      if (line[i] === 1) return null;
    }
    return Array(len).fill(0);
  }

  const k = clues.length;
  const prefZero = new Int32Array(len + 1);
  for (let i = 0; i < len; i++) {
    prefZero[i + 1] = prefZero[i] + (line[i] === 0 ? 1 : 0);
  }

  const canReach: boolean[][] = Array.from({ length: len + 1 }, () =>
    Array<boolean>(k + 1).fill(false)
  );
  canReach[len][k] = true;
  for (let pos = len - 1; pos >= 0; pos--) {
    canReach[pos][k] = line[pos] !== 1 && canReach[pos + 1][k];
  }

  for (let ci = k - 1; ci >= 0; ci--) {
    const c = clues[ci];
    for (let pos = len - 1; pos >= 0; pos--) {
      if (line[pos] !== 1 && canReach[pos + 1][ci]) {
        canReach[pos][ci] = true;
        continue;
      }
      if (pos + c <= len && prefZero[pos + c] - prefZero[pos] === 0) {
        if (ci === k - 1) {
          if (canReach[pos + c][k]) canReach[pos][ci] = true;
        } else if (
          pos + c < len &&
          line[pos + c] !== 1 &&
          canReach[pos + c + 1][ci + 1]
        ) {
          canReach[pos][ci] = true;
        }
      }
    }
  }

  if (!canReach[0][0]) return null;

  const dpFwd: boolean[][] = Array.from({ length: len + 1 }, () =>
    Array<boolean>(k + 1).fill(false)
  );
  dpFwd[0][0] = true;

  const canFill = new Uint8Array(len);
  const canEmpty = new Uint8Array(len);

  for (let pos = 0; pos <= len; pos++) {
    for (let ci = 0; ci <= k; ci++) {
      if (!dpFwd[pos][ci] || !canReach[pos][ci]) continue;
      if (pos < len && line[pos] !== 1 && canReach[pos + 1][ci]) {
        canEmpty[pos] = 1;
        dpFwd[pos + 1][ci] = true;
      }
      if (ci < k) {
        const c = clues[ci];
        if (pos + c <= len && prefZero[pos + c] - prefZero[pos] === 0) {
          if (ci === k - 1) {
            if (canReach[pos + c][k]) {
              for (let x = pos; x < pos + c; x++) canFill[x] = 1;
              dpFwd[pos + c][k] = true;
            }
          } else if (
            pos + c < len &&
            line[pos + c] !== 1 &&
            canReach[pos + c + 1][ci + 1]
          ) {
            for (let x = pos; x < pos + c; x++) canFill[x] = 1;
            canEmpty[pos + c] = 1;
            dpFwd[pos + c + 1][ci + 1] = true;
          }
        }
      }
    }
  }

  const out = line.slice();
  for (let i = 0; i < len; i++) {
    if (!canFill[i] && !canEmpty[i]) return null;
    if (canFill[i] && !canEmpty[i]) out[i] = 1;
    else if (!canFill[i] && canEmpty[i]) out[i] = 0;
  }
  return out;
}

function isNonogramLineSolvable(
  size: number,
  rowClues: number[][],
  colClues: number[][]
): boolean {
  const grid: number[][] = Array.from({ length: size }, () =>
    Array<number>(size).fill(-1)
  );

  let changed = true;
  while (changed) {
    changed = false;
    for (let r = 0; r < size; r++) {
      const next = solveNonogramLine(grid[r], rowClues[r]);
      if (!next) return false;
      for (let c = 0; c < size; c++) {
        if (next[c] !== grid[r][c]) {
          grid[r][c] = next[c];
          changed = true;
        }
      }
    }
    for (let c = 0; c < size; c++) {
      const col = Array.from({ length: size }, (_, r) => grid[r][c]);
      const next = solveNonogramLine(col, colClues[c]);
      if (!next) return false;
      for (let r = 0; r < size; r++) {
        if (next[r] !== grid[r][c]) {
          grid[r][c] = next[r];
          changed = true;
        }
      }
    }
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c] === -1) return false;
    }
  }
  return true;
}

function generateCandidateNonogram(size: number): {
  rowClues: number[][];
  colClues: number[][];
} {
  const density =
    size === 5 ? 0.6 : size === 10 ? 0.56 : size === 15 ? 0.54 : 0.52;
  const grid: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => Math.random() < density)
  );

  // Ensure every row and column has at least one filled cell for engaging clues
  for (let r = 0; r < size; r++) {
    if (grid[r].every((v) => !v)) {
      grid[r][Math.floor(Math.random() * size)] = true;
    }
  }
  for (let c = 0; c < size; c++) {
    if (grid.every((row) => !row[c])) {
      grid[Math.floor(Math.random() * size)][c] = true;
    }
  }

  const rowClues = grid.map((row) => computeLineClues(row));
  const colClues = Array.from({ length: size }, (_, c) =>
    computeLineClues(grid.map((row) => row[c]))
  );

  return { rowClues, colClues };
}

function generateNonogram(size: number): {
  rowClues: number[][];
  colClues: number[][];
} {
  let fallback: { rowClues: number[][]; colClues: number[][] } | null = null;
  for (let attempt = 0; attempt < 60; attempt++) {
    const candidate = generateCandidateNonogram(size);
    fallback = candidate;
    if (isNonogramLineSolvable(size, candidate.rowClues, candidate.colClues)) {
      return candidate;
    }
  }
  return fallback!;
}

function createEmptyBoard(size: number): CellMark[][] {
  return Array.from({ length: size }, () => Array<CellMark>(size).fill(0));
}

export function NonogramsGame({ hideStats, fullscreen }: NonogramsGameProps) {
  const saved = useRef(loadGameSession<NonogramSession>('nonograms')).current;

  const initialSize: NonogramSize =
    saved?.size === '5' ||
    saved?.size === '10' ||
    saved?.size === '15' ||
    saved?.size === '20'
      ? saved.size
      : '5';
  const initialN = Number(initialSize);

  const initialPuzzle = useRef(
    saved?.rowClues?.length === initialN && saved?.colClues?.length === initialN
      ? { rowClues: saved.rowClues, colClues: saved.colClues }
      : generateNonogram(initialN)
  ).current;

  const [size, setSize] = useState<NonogramSize>(initialSize);
  const [rowClues, setRowClues] = useState<number[][]>(initialPuzzle.rowClues);
  const [colClues, setColClues] = useState<number[][]>(initialPuzzle.colClues);
  const [board, setBoard] = useState<CellMark[][]>(() =>
    saved?.board?.length === initialN && saved.board[0]?.length === initialN
      ? saved.board
      : createEmptyBoard(initialN)
  );
  const [tool, setTool] = useState<'fill' | 'cross'>('fill');
  const [elapsedMs, setElapsedMs] = useState<number>(saved?.elapsedMs ?? 0);
  const [solved, setSolved] = useState<boolean>(saved?.solved ?? false);
  const [paused, setPaused] = useState<boolean>(
    saved && !saved.solved && saved.elapsedMs > 0 ? true : false
  );
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.solved ?? false);

  const dragMarkRef = useRef<CellMark | null>(null);
  const latestRef = useRef<NonogramSession>({
    size,
    rowClues,
    colClues,
    board,
    elapsedMs,
    solved,
    paused,
  });
  latestRef.current = {
    size,
    rowClues,
    colClues,
    board,
    elapsedMs,
    solved,
    paused,
  };

  useEffect(() => {
    saveGameSession('nonograms', latestRef.current);
  }, [size, rowClues, colClues, board, elapsedMs, solved, paused]);

  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveGameSession('nonograms', {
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
      dragMarkRef.current = null;
    };
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
    return () => {
      window.removeEventListener('pointerup', stopDrag);
      window.removeEventListener('pointercancel', stopDrag);
    };
  }, []);

  const startNewPuzzle = useCallback((nextSize: NonogramSize) => {
    const n = Number(nextSize);
    const next = generateNonogram(n);
    setSize(nextSize);
    setRowClues(next.rowClues);
    setColClues(next.colClues);
    setBoard(createEmptyBoard(n));
    setElapsedMs(0);
    setPaused(false);
    setSolved(false);
    setEndModalOpen(false);
  }, []);

  const clearBoard = useCallback(() => {
    if (solved) return;
    setBoard(createEmptyBoard(Number(size)));
  }, [size, solved]);

  const { rowDone, colDone, allSolved } = useMemo(() => {
    const n = board.length;
    const rDone = board.map((row, r) =>
      cluesEqual(computeLineClues(row.map((c) => c === 1)), rowClues[r] ?? [0])
    );
    const cDone = Array.from({ length: n }, (_, c) =>
      cluesEqual(
        computeLineClues(board.map((row) => row[c] === 1)),
        colClues[c] ?? [0]
      )
    );
    return {
      rowDone: rDone,
      colDone: cDone,
      allSolved: rDone.every(Boolean) && cDone.every(Boolean),
    };
  }, [board, colClues, rowClues]);

  const applyMark = useCallback(
    (r: number, c: number, mark: CellMark) => {
      if (solved || paused) return;
      setBoard((prev) => {
        if (prev[r][c] === mark) return prev;
        const next = prev.map((row) => [...row]);
        next[r][c] = mark;

        const n = next.length;
        const isWin =
          next.every((row, ri) =>
            cluesEqual(computeLineClues(row.map((v) => v === 1)), rowClues[ri])
          ) &&
          Array.from({ length: n }, (_, ci) =>
            cluesEqual(
              computeLineClues(next.map((row) => row[ci] === 1)),
              colClues[ci]
            )
          ).every(Boolean);

        if (isWin) {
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
    [colClues, paused, rowClues, solved]
  );

  const handleCellPointerDown = (
    r: number,
    c: number,
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    if (solved || paused) return;
    e.preventDefault();
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const isRight = e.button === 2;
    const desired: CellMark = isRight
      ? board[r][c] === 2
        ? 0
        : 2
      : tool === 'cross'
        ? board[r][c] === 2
          ? 0
          : 2
        : board[r][c] === 1
          ? 0
          : 1;
    dragMarkRef.current = desired;
    applyMark(r, c, desired);
  };

  const handleCellPointerEnter = (r: number, c: number) => {
    if (dragMarkRef.current === null || solved || paused) return;
    applyMark(r, c, dragMarkRef.current);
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
  const maxRowClues = Math.max(...rowClues.map((c) => c.length));
  const maxColClues = Math.max(...colClues.map((c) => c.length));

  const cellSizeClass =
    n === 5
      ? 'w-11 h-11 sm:w-12 sm:h-12'
      : n === 10
        ? 'w-7 h-7 sm:w-8 sm:h-8'
        : n === 15
          ? 'w-[17px] h-[17px] sm:w-[22px] sm:h-[22px]'
          : 'w-[13px] h-[13px] sm:w-[17px] sm:h-[17px]';

  const clueTextClass =
    n === 5
      ? 'text-xs'
      : n === 10
        ? 'text-[11px]'
        : 'text-[10px] leading-tight';

  const sizeOptions: SelectOption<NonogramSize>[] = [
    { value: '5', label: '5×5' },
    { value: '10', label: '10×10' },
    { value: '15', label: '15×15' },
    { value: '20', label: '20×20' },
  ];

  return (
    <div className="w-full flex flex-col items-center gap-4">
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
              ariaLabel="Select Nonogram grid size"
              className="w-24"
            />

            <IconButton
              variant={tool === 'cross' ? 'solid' : 'outline'}
              size="lg"
              label={tool === 'cross' ? 'Fill mode' : 'Mark empty (×) mode'}
              onClick={() => setTool((t) => (t === 'fill' ? 'cross' : 'fill'))}
            >
              {tool === 'cross' ? (
                <X className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Square className="h-4 w-4" strokeWidth={1.75} />
              )}
            </IconButton>

            <IconButton
              variant="outline"
              size="lg"
              label="Clear board"
              disabled={solved}
              onClick={clearBoard}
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

      <div className="relative flex justify-center max-w-full overflow-x-auto no-scrollbar">
        <div
          className="inline-grid select-none touch-none"
          style={{
            gridTemplateColumns: `minmax(${Math.max(2.2, maxRowClues * 0.9)}rem, auto) auto`,
          }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {/* Top-left corner spacer */}
          <div />

          {/* Column clues */}
          <div
            className="grid items-end pb-1.5"
            style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
          >
            {colClues.map((clues, c) => (
              <div
                key={c}
                style={{ minHeight: `${Math.max(1.5, maxColClues * 0.85)}rem` }}
                className={`flex flex-col items-center justify-end gap-0.5 font-mono tabular-nums font-semibold ${clueTextClass} ${
                  colDone[c] ? 'text-ink-faint' : 'text-ink-secondary'
                }`}
              >
                {clues.map((num, idx) => (
                  <span key={idx}>{num}</span>
                ))}
              </div>
            ))}
          </div>

          {/* Row clues */}
          <div
            className="grid pr-2 items-center"
            style={{ gridTemplateRows: `repeat(${n}, minmax(0, 1fr))` }}
          >
            {rowClues.map((clues, r) => (
              <div
                key={r}
                className={`flex items-center justify-end gap-1 font-mono tabular-nums font-semibold ${clueTextClass} ${
                  rowDone[r] ? 'text-ink-faint' : 'text-ink-secondary'
                }`}
              >
                {clues.map((num, idx) => (
                  <span key={idx}>{num}</span>
                ))}
              </div>
            ))}
          </div>

          {/* Board cells */}
          <div
            className="grid border border-line-strong rounded-md overflow-hidden bg-surface"
            style={{
              gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`,
            }}
            onPointerMove={handleGridPointerMove}
          >
            {board.map((row, r) =>
              row.map((val, c) => {
                const borderRight =
                  c < n - 1
                    ? (c + 1) % 5 === 0
                      ? 'border-r border-r-ink-faint'
                      : 'border-r border-r-line-subtle'
                    : '';
                const borderBottom =
                  r < n - 1
                    ? (r + 1) % 5 === 0
                      ? 'border-b border-b-ink-faint'
                      : 'border-b border-b-line-subtle'
                    : '';

                return (
                  <button
                    key={`${r}-${c}`}
                    type="button"
                    data-cell-r={r}
                    data-cell-c={c}
                    onPointerDown={(e) => handleCellPointerDown(r, c, e)}
                    onPointerEnter={() => handleCellPointerEnter(r, c)}
                    aria-label={`Row ${r + 1} Col ${c + 1}`}
                    className={`${cellSizeClass} ${borderRight} ${borderBottom} flex items-center justify-center transition-colors duration-75 cursor-pointer ${
                      val === 1
                        ? 'bg-accent text-accent-fg'
                        : 'bg-surface hover:bg-hover text-ink-faint'
                    }`}
                  >
                    {val === 2 && (
                      <X
                        className={n >= 15 ? 'w-2.5 h-2.5 sm:w-3 sm:h-3' : 'w-3.5 h-3.5'}
                        strokeWidth={2}
                      />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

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
        open={endModalOpen && (solved || allSolved)}
        outcome="won"
        title="Solved"
        metric={formatTimeShort(elapsedMs)}
        onClose={() => setEndModalOpen(false)}
        onRestart={() => startNewPuzzle(size)}
      />
    </div>
  );
}
