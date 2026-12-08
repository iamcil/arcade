import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playFlagSound, playRevealSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { SelectDropdown, type SelectOption } from '../ui/SelectDropdown';
import { GameEndModal } from './GameEndModal';
import { formatTimeShort } from './MinesweeperGame';

interface ShikakuGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

type ShikakuSize = '5' | '7' | '9' | '12' | '15';

interface ClueCell {
  r: number;
  c: number;
  value: number;
}

interface RectBox {
  id: number;
  r: number;
  c: number;
  h: number;
  w: number;
}

interface ShikakuSession {
  size: ShikakuSize;
  clues: ClueCell[];
  rects: RectBox[];
  elapsedMs: number;
  solved: boolean;
  paused: boolean;
}

interface RawRect {
  r: number;
  c: number;
  h: number;
  w: number;
}

interface ShikakuRectOpt {
  r: number;
  c: number;
  h: number;
  w: number;
}

function getShikakuClueOptions(n: number, clues: ClueCell[]): ShikakuRectOpt[][] {
  return clues.map((cl, idx) => {
    const opts: ShikakuRectOpt[] = [];
    const area = cl.value;
    for (let h = 1; h <= n; h++) {
      if (area % h !== 0) continue;
      const w = area / h;
      if (w > n) continue;
      for (let r = Math.max(0, cl.r - h + 1); r <= Math.min(cl.r, n - h); r++) {
        for (let c = Math.max(0, cl.c - w + 1); c <= Math.min(cl.c, n - w); c++) {
          let ok = true;
          for (let j = 0; j < clues.length; j++) {
            if (j === idx) continue;
            const o = clues[j];
            if (o.r >= r && o.r < r + h && o.c >= c && o.c < c + w) {
              ok = false;
              break;
            }
          }
          if (ok) opts.push({ r, c, h, w });
        }
      }
    }
    return opts;
  });
}

function isShikakuLogicSolvable(n: number, clues: ClueCell[]): boolean {
  const clueOptions = getShikakuClueOptions(n, clues);
  if (clueOptions.some((o) => o.length === 0)) return false;

  const owner = Array.from({ length: n }, () => Array(n).fill(-1));
  clues.forEach((cl, idx) => {
    owner[cl.r][cl.c] = idx;
  });
  const placed = Array(clues.length).fill(false);

  const validOpt = (clueIdx: number, opt: ShikakuRectOpt): boolean => {
    for (let r = opt.r; r < opt.r + opt.h; r++) {
      for (let c = opt.c; c < opt.c + opt.w; c++) {
        if (owner[r][c] !== -1 && owner[r][c] !== clueIdx) return false;
      }
    }
    return true;
  };

  const opts = clueOptions.map((list, i) => list.filter((o) => validOpt(i, o)));
  let progress = true;

  while (progress) {
    progress = false;

    for (let i = 0; i < clues.length; i++) {
      if (placed[i]) continue;
      opts[i] = opts[i].filter((o) => validOpt(i, o));
      if (opts[i].length === 0) return false;

      if (opts[i].length === 1) {
        const o = opts[i][0];
        placed[i] = true;
        for (let r = o.r; r < o.r + o.h; r++) {
          for (let c = o.c; c < o.c + o.w; c++) {
            owner[r][c] = i;
          }
        }
        progress = true;
        continue;
      }

      const counts = new Map<number, number>();
      for (const o of opts[i]) {
        for (let r = o.r; r < o.r + o.h; r++) {
          for (let c = o.c; c < o.c + o.w; c++) {
            const k = r * n + c;
            counts.set(k, (counts.get(k) ?? 0) + 1);
          }
        }
      }
      for (const [k, cnt] of counts.entries()) {
        if (cnt === opts[i].length) {
          const r = Math.floor(k / n);
          const c = k % n;
          if (owner[r][c] === -1) {
            owner[r][c] = i;
            progress = true;
          }
        }
      }
    }

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (owner[r][c] !== -1) continue;
        const covering: Array<{ i: number; o: ShikakuRectOpt }> = [];
        const clueSet = new Set<number>();

        for (let i = 0; i < clues.length; i++) {
          if (placed[i]) continue;
          for (const o of opts[i]) {
            if (
              r >= o.r &&
              r < o.r + o.h &&
              c >= o.c &&
              c < o.c + o.w &&
              validOpt(i, o)
            ) {
              covering.push({ i, o });
              clueSet.add(i);
              if (covering.length > 1 && clueSet.size > 1) break;
            }
          }
          if (covering.length > 1 && clueSet.size > 1) break;
        }

        if (covering.length === 0) return false;
        if (covering.length === 1) {
          const { i, o } = covering[0];
          placed[i] = true;
          opts[i] = [o];
          for (let rr = o.r; rr < o.r + o.h; rr++) {
            for (let cc = o.c; cc < o.c + o.w; cc++) {
              owner[rr][cc] = i;
            }
          }
          progress = true;
        } else if (clueSet.size === 1) {
          owner[r][c] = [...clueSet][0];
          progress = true;
        }
      }
    }
  }

  return placed.every(Boolean);
}

function countShikakuSolutions(
  n: number,
  clues: ClueCell[],
  limit = 2,
  maxNodes = 12000
): number {
  const clueOptions = getShikakuClueOptions(n, clues);
  if (clueOptions.some((o) => o.length === 0)) return 0;

  const grid = Array.from({ length: n }, () => Array(n).fill(-1));
  const usedClue = Array(clues.length).fill(false);
  let solutions = 0;
  let nodes = 0;

  const isRectFree = (opt: ShikakuRectOpt): boolean => {
    for (let rr = opt.r; rr < opt.r + opt.h; rr++) {
      for (let cc = opt.c; cc < opt.c + opt.w; cc++) {
        if (grid[rr][cc] !== -1) return false;
      }
    }
    return true;
  };

  const dfs = (placedCount: number) => {
    if (solutions >= limit || nodes++ > maxNodes) return;
    if (placedCount === clues.length) {
      solutions++;
      return;
    }

    let bestClue = -1;
    let bestOpts: ShikakuRectOpt[] | null = null;
    for (let i = 0; i < clues.length; i++) {
      if (usedClue[i]) continue;
      const compat = clueOptions[i].filter(isRectFree);
      if (compat.length === 0) return;
      if (bestOpts === null || compat.length < bestOpts.length) {
        bestClue = i;
        bestOpts = compat;
        if (compat.length === 1) break;
      }
    }

    if (bestClue === -1 || !bestOpts) return;

    usedClue[bestClue] = true;
    for (const opt of bestOpts) {
      for (let rr = opt.r; rr < opt.r + opt.h; rr++) {
        for (let cc = opt.c; cc < opt.c + opt.w; cc++) {
          grid[rr][cc] = bestClue;
        }
      }
      dfs(placedCount + 1);
      for (let rr = opt.r; rr < opt.r + opt.h; rr++) {
        for (let cc = opt.c; cc < opt.c + opt.w; cc++) {
          grid[rr][cc] = -1;
        }
      }
      if (solutions >= limit || nodes > maxNodes) break;
    }
    usedClue[bestClue] = false;
  };

  dfs(0);
  return nodes > maxNodes ? -1 : solutions;
}

function generateShikakuPartition(n: number): RawRect[] {
  let rects: RawRect[] = [{ r: 0, c: 0, h: n, w: n }];
  const maxArea = n >= 15 ? 14 : n >= 12 ? 12 : 9;
  const maxIter = Math.max(120, n * n * 3);
  const minRectsBeforeBreak = Math.floor((n * n) / 6);

  for (let iter = 0; iter < maxIter; iter++) {
    const splittable = rects.filter((rect) => rect.h * rect.w >= 4);
    if (splittable.length === 0) break;

    const oversized = splittable.filter((r) => r.h * r.w > maxArea);
    const pool = oversized.length > 0 ? oversized : splittable;
    if (
      oversized.length === 0 &&
      rects.length >= minRectsBeforeBreak &&
      Math.random() < (n >= 12 ? 0.15 : 0.25)
    ) {
      break;
    }

    const target = pool[Math.floor(Math.random() * pool.length)];
    const splits: Array<[RawRect, RawRect]> = [];

    for (let h1 = 1; h1 < target.h; h1++) {
      const h2 = target.h - h1;
      if (h1 * target.w >= 2 && h2 * target.w >= 2) {
        splits.push([
          { r: target.r, c: target.c, h: h1, w: target.w },
          { r: target.r + h1, c: target.c, h: h2, w: target.w },
        ]);
      }
    }

    for (let w1 = 1; w1 < target.w; w1++) {
      const w2 = target.w - w1;
      if (target.h * w1 >= 2 && target.h * w2 >= 2) {
        splits.push([
          { r: target.r, c: target.c, h: target.h, w: w1 },
          { r: target.r, c: target.c + w1, h: target.h, w: w2 },
        ]);
      }
    }

    if (splits.length === 0) {
      if (oversized.length === 0) break;
      continue;
    }

    const goodSplits = splits.filter(
      ([a, b]) => a.h * a.w <= maxArea && b.h * b.w <= maxArea
    );
    const pickPool = goodSplits.length > 0 ? goodSplits : splits;
    const [a, b] = pickPool[Math.floor(Math.random() * pickPool.length)];
    rects = rects.filter((r) => r !== target).concat([a, b]);
  }

  return rects;
}

function generateShikaku(n: number): ClueCell[] {
  let uniqueFallback: ClueCell[] | null = null;
  let lastCandidate: ClueCell[] | null = null;

  for (let pAttempt = 0; pAttempt < 80; pAttempt++) {
    const rects = generateShikakuPartition(n);
    const clueAttempts = n >= 12 ? 15 : 10;

    for (let cAttempt = 0; cAttempt < clueAttempts; cAttempt++) {
      const clues = rects.map((rect) => {
        const cornerBias = n >= 9 && Math.random() < 0.65;
        const r = cornerBias
          ? Math.random() < 0.5
            ? rect.r
            : rect.r + rect.h - 1
          : rect.r + Math.floor(Math.random() * rect.h);
        const c = cornerBias
          ? Math.random() < 0.5
            ? rect.c
            : rect.c + rect.w - 1
          : rect.c + Math.floor(Math.random() * rect.w);
        return { r, c, value: rect.h * rect.w };
      });
      lastCandidate = clues;

      if (isShikakuLogicSolvable(n, clues)) {
        return clues;
      }
      if (!uniqueFallback && countShikakuSolutions(n, clues, 2, 12000) === 1) {
        uniqueFallback = clues;
      }
    }
  }

  return uniqueFallback ?? lastCandidate ?? [{ r: 0, c: 0, value: n * n }];
}

function rectsOverlap(a: Omit<RectBox, 'id'>, b: Omit<RectBox, 'id'>): boolean {
  return (
    a.r < b.r + b.h &&
    a.r + a.h > b.r &&
    a.c < b.c + b.w &&
    a.c + a.w > b.c
  );
}

function isRectValid(rect: Omit<RectBox, 'id'>, clues: ClueCell[]): boolean {
  const inside = clues.filter(
    (cl) =>
      cl.r >= rect.r &&
      cl.r < rect.r + rect.h &&
      cl.c >= rect.c &&
      cl.c < rect.c + rect.w
  );
  return inside.length === 1 && inside[0].value === rect.h * rect.w;
}

export function ShikakuGame({ hideStats, fullscreen }: ShikakuGameProps) {
  const saved = useRef(loadGameSession<ShikakuSession>('shikaku')).current;

  const initialSize: ShikakuSize =
    saved?.size === '5' ||
    saved?.size === '7' ||
    saved?.size === '9' ||
    saved?.size === '12' ||
    saved?.size === '15'
      ? saved.size
      : '5';
  const initialN = Number(initialSize);

  const [size, setSize] = useState<ShikakuSize>(initialSize);
  const [clues, setClues] = useState<ClueCell[]>(() =>
    saved?.clues?.length &&
    saved.clues.every(
      (cl) => cl.r >= 0 && cl.r < initialN && cl.c >= 0 && cl.c < initialN
    )
      ? saved.clues
      : generateShikaku(initialN)
  );
  const [rects, setRects] = useState<RectBox[]>(() => saved?.rects ?? []);
  const [drag, setDrag] = useState<{
    r1: number;
    c1: number;
    r2: number;
    c2: number;
  } | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number>(saved?.elapsedMs ?? 0);
  const [solved, setSolved] = useState<boolean>(saved?.solved ?? false);
  const [paused, setPaused] = useState<boolean>(
    saved && !saved.solved && saved.elapsedMs > 0 ? true : false
  );
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.solved ?? false);

  const nextIdRef = useRef<number>(
    (saved?.rects?.reduce((m, r) => Math.max(m, r.id), 0) ?? 0) + 1
  );
  const boardRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef(drag);
  dragRef.current = drag;

  const latestRef = useRef<ShikakuSession>({
    size,
    clues,
    rects,
    elapsedMs,
    solved,
    paused,
  });
  latestRef.current = { size, clues, rects, elapsedMs, solved, paused };

  useEffect(() => {
    saveGameSession('shikaku', latestRef.current);
  }, [size, clues, rects, elapsedMs, solved, paused]);

  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveGameSession('shikaku', {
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

  const startNewPuzzle = useCallback((nextSize: ShikakuSize) => {
    setSize(nextSize);
    setClues(generateShikaku(Number(nextSize)));
    setRects([]);
    setDrag(null);
    setElapsedMs(0);
    setPaused(false);
    setSolved(false);
    setEndModalOpen(false);
  }, []);

  const n = Number(size);

  const clueGrid = useMemo(() => {
    const map = new Map<string, number>();
    for (const cl of clues) {
      map.set(`${cl.r},${cl.c}`, cl.value);
    }
    return map;
  }, [clues]);

  const getCellFromPoint = useCallback(
    (clientX: number, clientY: number): { r: number; c: number } | null => {
      const el = boardRef.current;
      if (!el) return null;
      const box = el.getBoundingClientRect();
      const c = Math.floor(((clientX - box.left) / box.width) * n);
      const r = Math.floor(((clientY - box.top) / box.height) * n);
      return {
        r: Math.max(0, Math.min(n - 1, r)),
        c: Math.max(0, Math.min(n - 1, c)),
      };
    },
    [n]
  );

  const commitRects = useCallback(
    (nextRects: RectBox[]) => {
      setRects(nextRects);
      const coveredArea = nextRects.reduce((acc, r) => acc + r.h * r.w, 0);
      const allValid = nextRects.every((r) => isRectValid(r, clues));
      if (coveredArea === n * n && allValid) {
        setSolved(true);
        setEndModalOpen(true);
        playWinSound();
      }
    },
    [clues, n]
  );

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      const cell = getCellFromPoint(e.clientX, e.clientY);
      if (!cell) return;
      setDrag((prev) =>
        prev ? { ...prev, r2: cell.r, c2: cell.c } : null
      );
    };

    const handlePointerUp = () => {
      const curDrag = dragRef.current;
      if (!curDrag) return;
      setDrag(null);

      const minR = Math.min(curDrag.r1, curDrag.r2);
      const minC = Math.min(curDrag.c1, curDrag.c2);
      const h = Math.abs(curDrag.r2 - curDrag.r1) + 1;
      const w = Math.abs(curDrag.c2 - curDrag.c1) + 1;

      if (h === 1 && w === 1) {
        // Single click removes an existing rectangle covering that cell
        const hit = rects.find(
          (rect) =>
            minR >= rect.r &&
            minR < rect.r + rect.h &&
            minC >= rect.c &&
            minC < rect.c + rect.w
        );
        if (hit) {
          playFlagSound(false);
          commitRects(rects.filter((r) => r.id !== hit.id));
        }
        return;
      }

      const candidate: RectBox = {
        id: nextIdRef.current++,
        r: minR,
        c: minC,
        h,
        w,
      };
      const remaining = rects.filter((r) => !rectsOverlap(r, candidate));
      playRevealSound(isRectValid(candidate, clues));
      commitRects([...remaining, candidate]);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [clues, commitRects, getCellFromPoint, rects]);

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

  const sizeOptions: SelectOption<ShikakuSize>[] = [
    { value: '5', label: '5×5' },
    { value: '7', label: '7×7' },
    { value: '9', label: '9×9' },
    { value: '12', label: '12×12' },
    { value: '15', label: '15×15' },
  ];

  const previewRect = drag
    ? {
        r: Math.min(drag.r1, drag.r2),
        c: Math.min(drag.c1, drag.c2),
        h: Math.abs(drag.r2 - drag.r1) + 1,
        w: Math.abs(drag.c2 - drag.c1) + 1,
      }
    : null;

  return (
    <div
      className={`w-full ${
        n >= 15 ? 'max-w-[460px]' : n >= 12 ? 'max-w-[420px]' : 'max-w-[380px]'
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
              ariaLabel="Select Shikaku grid size"
              className="w-24"
            />

            <IconButton
              variant="outline"
              size="lg"
              label="Clear rectangles"
              disabled={solved}
              onClick={() => {
                setRects([]);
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
        ref={boardRef}
        onPointerDown={(e) => {
          if (solved || paused || e.button === 2) return;
          const cell = getCellFromPoint(e.clientX, e.clientY);
          if (!cell) return;
          setDrag({ r1: cell.r, c1: cell.c, r2: cell.r, c2: cell.c });
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (solved || paused) return;
          const cell = getCellFromPoint(e.clientX, e.clientY);
          if (!cell) return;
          const hit = rects.find(
            (rect) =>
              cell.r >= rect.r &&
              cell.r < rect.r + rect.h &&
              cell.c >= rect.c &&
              cell.c < rect.c + rect.w
          );
          if (hit) {
            playFlagSound(false);
            commitRects(rects.filter((r) => r.id !== hit.id));
          }
        }}
        className="relative w-full aspect-square bg-surface border border-line-strong rounded-xl overflow-hidden select-none touch-none cursor-crosshair"
      >
        {/* Base Grid */}
        <div
          className="grid w-full h-full"
          style={{
            gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${n}, minmax(0, 1fr))`,
          }}
        >
          {Array.from({ length: n * n }, (_, idx) => {
            const r = Math.floor(idx / n);
            const c = idx % n;
            const clueVal = clueGrid.get(`${r},${c}`);
            return (
              <div
                key={idx}
                className="border-r border-b border-line-subtle flex items-center justify-center relative z-20 pointer-events-none"
              >
                {clueVal !== undefined && (
                  <span
                    className={`font-mono tabular-nums font-bold text-ink-strong ${
                      n >= 15
                        ? 'text-[11px] sm:text-xs'
                        : n >= 12
                          ? 'text-xs sm:text-sm'
                          : n === 9
                            ? 'text-sm'
                            : 'text-base sm:text-lg'
                    }`}
                  >
                    {clueVal}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Placed rectangles */}
        {rects.map((rect) => {
          const valid = isRectValid(rect, clues);
          return (
            <div
              key={rect.id}
              style={{
                top: `${(rect.r / n) * 100}%`,
                left: `${(rect.c / n) * 100}%`,
                height: `${(rect.h / n) * 100}%`,
                width: `${(rect.w / n) * 100}%`,
              }}
              className={`absolute pointer-events-none z-10 ${
                n >= 12 ? 'p-px' : 'p-0.5'
              }`}
            >
              <div
                className={`w-full h-full ${
                  n >= 12 ? 'rounded-sm border-[1.5px]' : 'rounded-md border-2'
                } ${
                  valid
                    ? 'border-ink-strong bg-subtle/80'
                    : 'border-danger-line bg-danger/70'
                }`}
              />
            </div>
          );
        })}

        {/* Active drag preview */}
        {previewRect && (
          <div
            style={{
              top: `${(previewRect.r / n) * 100}%`,
              left: `${(previewRect.c / n) * 100}%`,
              height: `${(previewRect.h / n) * 100}%`,
              width: `${(previewRect.w / n) * 100}%`,
            }}
            className={`absolute pointer-events-none z-30 ${
              n >= 12 ? 'p-px' : 'p-0.5'
            }`}
          >
            <div
              className={`w-full h-full border-2 border-dashed border-line-focus bg-hover-strong/40 flex items-end justify-end p-1 ${
                n >= 12 ? 'rounded-sm' : 'rounded-md'
              }`}
            >
              <span className="font-mono tabular-nums text-[10px] font-bold text-ink-strong">
                {previewRect.h * previewRect.w}
              </span>
            </div>
          </div>
        )}

        {paused && (
          <div className="absolute inset-0 bg-surface-glass backdrop-blur-xs flex items-center justify-center z-40">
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
