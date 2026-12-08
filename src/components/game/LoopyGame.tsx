import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Minus, Pause, Play, RotateCcw, Timer, X } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playFlagSound, playRevealSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { SelectDropdown, type SelectOption } from '../ui/SelectDropdown';
import { GameEndModal } from './GameEndModal';
import { formatTimeShort } from './MinesweeperGame';

interface LoopyGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

type LoopySize = '5' | '7' | '9' | '11';
// 0 = empty, 1 = line, 2 = cross
type EdgeState = 0 | 1 | 2;

interface LoopySession {
  size: LoopySize;
  clues: (number | null)[][];
  hEdges: EdgeState[][];
  vEdges: EdgeState[][];
  elapsedMs: number;
  solved: boolean;
  paused: boolean;
}

function isSimpleRegion(inside: boolean[][]): boolean {
  const n = inside.length;

  // 1. Check no 2x2 diagonal checkerboard pinch (using outer false border)
  const get = (r: number, c: number) =>
    r >= 0 && r < n && c >= 0 && c < n ? inside[r][c] : false;

  for (let r = -1; r < n; r++) {
    for (let c = -1; c < n; c++) {
      const a = get(r, c);
      const b = get(r, c + 1);
      const d = get(r + 1, c);
      const e = get(r + 1, c + 1);
      if ((a && e && !b && !d) || (b && d && !a && !e)) {
        return false;
      }
    }
  }

  // 2. Check inside is 4-connected
  let inCount = 0;
  let inStart: [number, number] | null = null;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (inside[r][c]) {
        inCount++;
        if (!inStart) inStart = [r, c];
      }
    }
  }
  if (inCount === 0 || !inStart) return false;

  const visIn = Array.from({ length: n }, () => Array(n).fill(false));
  const qIn: Array<[number, number]> = [inStart];
  visIn[inStart[0]][inStart[1]] = true;
  let seenIn = 0;
  while (qIn.length > 0) {
    const [r, c] = qIn.shift()!;
    seenIn++;
    for (const [dr, dc] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < n && nc >= 0 && nc < n && inside[nr][nc] && !visIn[nr][nc]) {
        visIn[nr][nc] = true;
        qIn.push([nr, nc]);
      }
    }
  }
  if (seenIn !== inCount) return false;

  // 3. Check outside (with 1-cell border ring) is 4-connected (no holes)
  const m = n + 2;
  const visOut = Array.from({ length: m }, () => Array(m).fill(false));
  const qOut: Array<[number, number]> = [[0, 0]];
  visOut[0][0] = true;
  let seenOut = 0;
  const expectedOut = m * m - inCount;

  while (qOut.length > 0) {
    const [r, c] = qOut.shift()!;
    seenOut++;
    for (const [dr, dc] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nr >= m || nc < 0 || nc >= m || visOut[nr][nc]) continue;
      if (!get(nr - 1, nc - 1)) {
        visOut[nr][nc] = true;
        qOut.push([nr, nc]);
      }
    }
  }

  return seenOut === expectedOut;
}

function solveLoopyCells(
  clues: (number | null)[][],
  limit = 2,
  maxNodes = 400
): number {
  const n = clues.length;
  // -1 unknown, 0 outside, 1 inside
  const grid: number[][] = Array.from({ length: n }, () =>
    Array<number>(n).fill(-1)
  );
  let sols = 0;
  let nodes = 0;
  let aborted = false;

  const getCell = (g: number[][], r: number, c: number): number =>
    r >= 0 && r < n && c >= 0 && c < n ? g[r][c] : 0;

  const isPartialTopologyOk = (g: number[][]): boolean => {
    // 1. Check 1-cells are potentially connected through non-0 cells
    let firstIn: [number, number] | null = null;
    let totalIn = 0;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (g[r][c] === 1) {
          if (!firstIn) firstIn = [r, c];
          totalIn++;
        }
      }
    }
    if (firstIn) {
      const vis = Array.from({ length: n }, () => new Uint8Array(n));
      const q: Array<[number, number]> = [firstIn];
      vis[firstIn[0]][firstIn[1]] = 1;
      let seenIn = 0;
      for (let head = 0; head < q.length; head++) {
        const [r, c] = q[head];
        if (g[r][c] === 1) seenIn++;
        for (const [dr, dc] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ]) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= n || nc < 0 || nc >= n || vis[nr][nc]) continue;
          if (g[nr][nc] !== 0) {
            vis[nr][nc] = 1;
            q.push([nr, nc]);
          }
        }
      }
      if (seenIn !== totalIn) return false;
    }

    // 2. Check all 0-cells can reach the outside border through non-1 cells
    const m = n + 2;
    const visOut = Array.from({ length: m }, () => new Uint8Array(m));
    const qOut: Array<[number, number]> = [[0, 0]];
    visOut[0][0] = 1;
    for (let head = 0; head < qOut.length; head++) {
      const [r, c] = qOut[head];
      for (const [dr, dc] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= m || nc < 0 || nc >= m || visOut[nr][nc]) continue;
        const gr = nr - 1;
        const gc = nc - 1;
        const val = gr >= 0 && gr < n && gc >= 0 && gc < n ? g[gr][gc] : 0;
        if (val !== 1) {
          visOut[nr][nc] = 1;
          qOut.push([nr, nc]);
        }
      }
    }
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (g[r][c] === 0 && !visOut[r + 1][c + 1]) return false;
      }
    }

    return true;
  };

  const propagate = (g: number[][]): boolean => {
    let changed = true;
    while (changed) {
      changed = false;

      // Clue constraints
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const k = clues[r][c];
          if (k === null) continue;

          const nbs: Array<[number, number, number]> = [
            [r - 1, c, getCell(g, r - 1, c)],
            [r + 1, c, getCell(g, r + 1, c)],
            [r, c - 1, getCell(g, r, c - 1)],
            [r, c + 1, getCell(g, r, c + 1)],
          ];

          const me = g[r][c];
          if (me !== -1) {
            let diff = 0;
            const unk: Array<[number, number]> = [];
            for (const [nr, nc, val] of nbs) {
              if (val === -1) unk.push([nr, nc]);
              else if (val !== me) diff++;
            }
            if (diff > k || diff + unk.length < k) return false;
            if (diff === k && unk.length > 0) {
              for (const [nr, nc] of unk) {
                g[nr][nc] = me;
              }
              changed = true;
            } else if (diff + unk.length === k && unk.length > 0) {
              for (const [nr, nc] of unk) {
                g[nr][nc] = 1 - me;
              }
              changed = true;
            }
          } else {
            let cnt0 = 0;
            let cnt1 = 0;
            let cntUnk = 0;
            for (const [, , val] of nbs) {
              if (val === 0) cnt0++;
              else if (val === 1) cnt1++;
              else cntUnk++;
            }
            // If me = 0, active edges = cnt1 .. cnt1 + cntUnk
            const ok0 = cnt1 <= k && cnt1 + cntUnk >= k;
            // If me = 1, active edges = cnt0 .. cnt0 + cntUnk
            const ok1 = cnt0 <= k && cnt0 + cntUnk >= k;
            if (!ok0 && !ok1) return false;
            if (ok0 && !ok1) {
              g[r][c] = 0;
              changed = true;
            } else if (!ok0 && ok1) {
              g[r][c] = 1;
              changed = true;
            }
          }
        }
      }

      // 2x2 vertex pinch rule: vertex degree cannot be 4 (forbids [1,0;0,1] & [0,1;1,0])
      for (let vr = 0; vr <= n; vr++) {
        for (let vc = 0; vc <= n; vc++) {
          const coords: Array<[number, number]> = [
            [vr - 1, vc - 1],
            [vr - 1, vc],
            [vr, vc - 1],
            [vr, vc],
          ];
          const vals = coords.map(([rr, cc]) => getCell(g, rr, cc));
          const unkIdx = vals.findIndex((v) => v === -1);
          if (unkIdx === -1) {
            if (vals[0] === vals[3] && vals[1] === vals[2] && vals[0] !== vals[1]) {
              return false;
            }
          } else if (vals.filter((v) => v === -1).length === 1) {
            const diagIdx = 3 - unkIdx;
            const o1 = unkIdx === 0 || unkIdx === 3 ? 1 : 0;
            const o2 = 3 - o1;
            if (vals[o1] === vals[o2] && vals[diagIdx] !== vals[o1]) {
              const [ur, uc] = coords[unkIdx];
              g[ur][uc] = vals[o1];
              changed = true;
            }
          }
        }
      }
    }

    return isPartialTopologyOk(g);
  };

  const dfs = (g: number[][]) => {
    if (sols >= limit || aborted) return;
    nodes++;
    if (nodes > maxNodes) {
      aborted = true;
      return;
    }

    if (!propagate(g)) return;

    // Pick best unknown cell (prefer adjacent to clues/known cells)
    let bestR = -1;
    let bestC = -1;
    let bestScore = -1;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (g[r][c] !== -1) continue;
        let score = clues[r][c] !== null ? 3 : 0;
        for (const [dr, dc] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ]) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nr >= n || nc < 0 || nc >= n) {
            score += 2;
          } else {
            if (g[nr][nc] !== -1) score += 2;
            if (clues[nr][nc] !== null) score += 1;
          }
        }
        if (score > bestScore) {
          bestScore = score;
          bestR = r;
          bestC = c;
        }
      }
    }

    if (bestR === -1) {
      const boolGrid = g.map((row) => row.map((v) => v === 1));
      if (isSimpleRegion(boolGrid)) sols++;
      return;
    }

    for (const val of [1, 0]) {
      const copy = g.map((row) => row.slice());
      copy[bestR][bestC] = val;
      dfs(copy);
      if (sols >= limit || aborted) return;
    }
  };

  dfs(grid);
  return aborted ? limit : sols;
}

function generateLoopy(n: number): (number | null)[][] {
  const inside = Array.from({ length: n }, () => Array(n).fill(false));
  const sr = Math.floor(Math.random() * Math.max(1, n - 1));
  const sc = Math.floor(Math.random() * Math.max(1, n - 1));
  inside[sr][sc] = true;
  inside[sr + 1][sc] = true;
  inside[sr][sc + 1] = true;
  inside[sr + 1][sc + 1] = true;

  let insideCount = 4;
  const targetMin = Math.floor(n * n * 0.36);
  const targetMax = Math.floor(n * n * 0.62);

  for (let step = 0; step < n * n * 6; step++) {
    const r = Math.floor(Math.random() * n);
    const c = Math.floor(Math.random() * n);
    const currentlyIn = inside[r][c];

    if (currentlyIn && insideCount <= targetMin) continue;
    if (!currentlyIn && insideCount >= targetMax) continue;
    if (currentlyIn && Math.random() > 0.35) continue;

    inside[r][c] = !currentlyIn;
    if (isSimpleRegion(inside)) {
      insideCount += currentlyIn ? -1 : 1;
    } else {
      inside[r][c] = currentlyIn;
    }
  }

  const get = (r: number, c: number) =>
    r >= 0 && r < n && c >= 0 && c < n ? inside[r][c] : false;

  const fullCounts: number[][] = Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (_, c) => {
      const me = get(r, c);
      let count = 0;
      if (me !== get(r - 1, c)) count++;
      if (me !== get(r + 1, c)) count++;
      if (me !== get(r, c - 1)) count++;
      if (me !== get(r, c + 1)) count++;
      return count;
    })
  );

  // Prune clues while keeping the solution strictly unique
  const clues: (number | null)[][] = fullCounts.map((row) => row.slice());
  const coords: Array<[number, number]> = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) coords.push([r, c]);
  }
  for (let i = coords.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [coords[i], coords[j]] = [coords[j], coords[i]];
  }

  const targetRemovals = Math.floor(n * n * 0.44);
  const startMs = Date.now();
  let removed = 0;

  for (const [r, c] of coords) {
    if (removed >= targetRemovals || Date.now() - startMs > 140) break;
    const prev = clues[r][c];
    clues[r][c] = null;
    if (solveLoopyCells(clues, 2, 400) === 1) {
      removed++;
    } else {
      clues[r][c] = prev;
    }
  }

  return clues;
}

function createEmptyEdges(n: number): {
  hEdges: EdgeState[][];
  vEdges: EdgeState[][];
} {
  return {
    hEdges: Array.from({ length: n + 1 }, () => Array<EdgeState>(n).fill(0)),
    vEdges: Array.from({ length: n }, () => Array<EdgeState>(n + 1).fill(0)),
  };
}

function evaluateLoopy(
  clues: (number | null)[][],
  hEdges: EdgeState[][],
  vEdges: EdgeState[][]
): {
  vertexOver: boolean[][];
  cellStatus: Array<Array<'ok' | 'done' | 'bad'>>;
  solved: boolean;
} {
  const n = clues.length;
  const deg = Array.from({ length: n + 1 }, () => Array(n + 1).fill(0));
  const adj = new Map<string, string[]>();
  let totalEdges = 0;
  let startKey: string | null = null;

  const addAdj = (u: string, v: string) => {
    if (!adj.has(u)) adj.set(u, []);
    adj.get(u)!.push(v);
  };

  for (let r = 0; r <= n; r++) {
    for (let c = 0; c < n; c++) {
      if (hEdges[r][c] === 1) {
        totalEdges++;
        deg[r][c]++;
        deg[r][c + 1]++;
        const u = `${r},${c}`;
        const v = `${r},${c + 1}`;
        addAdj(u, v);
        addAdj(v, u);
        if (!startKey) startKey = u;
      }
    }
  }

  for (let r = 0; r < n; r++) {
    for (let c = 0; c <= n; c++) {
      if (vEdges[r][c] === 1) {
        totalEdges++;
        deg[r][c]++;
        deg[r + 1][c]++;
        const u = `${r},${c}`;
        const v = `${r + 1},${c}`;
        addAdj(u, v);
        addAdj(v, u);
        if (!startKey) startKey = u;
      }
    }
  }

  const vertexOver = deg.map((row) => row.map((d) => d > 2));

  let allCluesDone = true;
  const cellStatus: Array<Array<'ok' | 'done' | 'bad'>> = clues.map((row, r) =>
    row.map((clue, c) => {
      if (clue === null) return 'ok';
      const sides = [
        hEdges[r][c],
        hEdges[r + 1][c],
        vEdges[r][c],
        vEdges[r][c + 1],
      ];
      const lines = sides.filter((s) => s === 1).length;
      const crosses = sides.filter((s) => s === 2).length;
      if (lines > clue || 4 - crosses < clue) {
        allCluesDone = false;
        return 'bad';
      }
      if (lines === clue) return 'done';
      allCluesDone = false;
      return 'ok';
    })
  );

  let singleLoop = false;
  if (totalEdges > 0 && startKey && allCluesDone) {
    let allDeg2Or0 = true;
    let activeVerts = 0;
    for (let r = 0; r <= n; r++) {
      for (let c = 0; c <= n; c++) {
        if (deg[r][c] !== 0 && deg[r][c] !== 2) allDeg2Or0 = false;
        if (deg[r][c] === 2) activeVerts++;
      }
    }
    if (allDeg2Or0 && activeVerts > 0) {
      const vis = new Set<string>([startKey]);
      const q = [startKey];
      while (q.length > 0) {
        const cur = q.shift()!;
        for (const nb of adj.get(cur) ?? []) {
          if (!vis.has(nb)) {
            vis.add(nb);
            q.push(nb);
          }
        }
      }
      singleLoop = vis.size === activeVerts;
    }
  }

  return {
    vertexOver,
    cellStatus,
    solved: allCluesDone && singleLoop,
  };
}

export function LoopyGame({ hideStats, fullscreen }: LoopyGameProps) {
  const saved = useRef(loadGameSession<LoopySession>('loopy')).current;

  const initialSize: LoopySize =
    saved?.size === '5' ||
    saved?.size === '7' ||
    saved?.size === '9' ||
    saved?.size === '11'
      ? saved.size
      : '5';
  const initialN = Number(initialSize);

  const [size, setSize] = useState<LoopySize>(initialSize);
  const [clues, setClues] = useState<(number | null)[][]>(() =>
    saved?.clues?.length === initialN ? saved.clues : generateLoopy(initialN)
  );
  const initialEdges = useRef(
    saved?.hEdges?.length === initialN + 1 && saved?.vEdges?.length === initialN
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

  const latestRef = useRef<LoopySession>({
    size,
    clues,
    hEdges,
    vEdges,
    elapsedMs,
    solved,
    paused,
  });
  latestRef.current = { size, clues, hEdges, vEdges, elapsedMs, solved, paused };

  useEffect(() => {
    saveGameSession('loopy', latestRef.current);
  }, [size, clues, hEdges, vEdges, elapsedMs, solved, paused]);

  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveGameSession('loopy', {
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

  const evaluation = useMemo(
    () => evaluateLoopy(clues, hEdges, vEdges),
    [clues, hEdges, vEdges]
  );

  const startNewPuzzle = useCallback((nextSize: LoopySize) => {
    const n = Number(nextSize);
    const empty = createEmptyEdges(n);
    setSize(nextSize);
    setClues(generateLoopy(n));
    setHEdges(empty.hEdges);
    setVEdges(empty.vEdges);
    setElapsedMs(0);
    setPaused(false);
    setSolved(false);
    setEndModalOpen(false);
  }, []);

  const toggleEdge = useCallback(
    (kind: 'h' | 'v', r: number, c: number, rightClick: boolean) => {
      if (solved || paused) return;
      const useCross = rightClick || tool === 'cross';
      const targetVal: EdgeState = useCross ? 2 : 1;

      const nextH = hEdges.map((row) => [...row]);
      const nextV = vEdges.map((row) => [...row]);

      if (kind === 'h') {
        nextH[r][c] = nextH[r][c] === targetVal ? 0 : targetVal;
      } else {
        nextV[r][c] = nextV[r][c] === targetVal ? 0 : targetVal;
      }

      setHEdges(nextH);
      setVEdges(nextV);

      if (evaluateLoopy(clues, nextH, nextV).solved) {
        setSolved(true);
        setEndModalOpen(true);
        playWinSound();
      } else if (useCross) {
        playFlagSound((kind === 'h' ? nextH[r][c] : nextV[r][c]) === 2);
      } else {
        playRevealSound((kind === 'h' ? nextH[r][c] : nextV[r][c]) === 1);
      }
    },
    [clues, hEdges, paused, solved, tool, vEdges]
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
  const pad = 22;
  const cellPx = 44;
  const vb = pad * 2 + n * cellPx;

  const sizeOptions: SelectOption<LoopySize>[] = [
    { value: '5', label: '5×5' },
    { value: '7', label: '7×7' },
    { value: '9', label: '9×9' },
    { value: '11', label: '11×11' },
  ];

  return (
    <div
      className={`w-full ${
        n >= 11 ? 'max-w-[430px]' : 'max-w-[390px]'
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
              ariaLabel="Select Loopy grid size"
              className="w-24"
            />

            <IconButton
              variant={tool === 'cross' ? 'solid' : 'outline'}
              size="lg"
              label={tool === 'cross' ? 'Line mode' : 'Exclude edge (×) mode'}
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
              label="Clear lines"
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
        className="relative w-full aspect-square bg-surface border border-line-strong rounded-xl overflow-hidden select-none"
        onContextMenu={(e) => e.preventDefault()}
      >
        <svg viewBox={`0 0 ${vb} ${vb}`} className="w-full h-full block">
          {/* Clue numbers inside cells */}
          {clues.map((row, r) =>
            row.map((clue, c) => {
              if (clue === null) return null;
              const status = evaluation.cellStatus[r][c];
              return (
                <text
                  key={`clue-${r}-${c}`}
                  x={pad + (c + 0.5) * cellPx}
                  y={pad + (r + 0.5) * cellPx + 1}
                  textAnchor="middle"
                  dominantBaseline="central"
                  style={{
                    fill:
                      status === 'bad'
                        ? 'var(--danger-icon)'
                        : status === 'done'
                          ? 'var(--text-faint)'
                          : 'var(--text-strong)',
                  }}
                  className={`font-mono font-bold pointer-events-none select-none ${
                    n >= 11 ? 'text-base' : 'text-lg'
                  }`}
                >
                  {clue}
                </text>
              );
            })
          )}

          {/* Horizontal edges */}
          {hEdges.map((row, r) =>
            row.map((state, c) => {
              const x1 = pad + c * cellPx;
              const x2 = pad + (c + 1) * cellPx;
              const y = pad + r * cellPx;
              const mx = (x1 + x2) / 2;
              return (
                <g key={`h-${r}-${c}`}>
                  <line
                    x1={x1}
                    y1={y}
                    x2={x2}
                    y2={y}
                    stroke="currentColor"
                    className={
                      state === 1 ? 'text-ink-strong' : 'text-line-strong/60'
                    }
                    strokeWidth={state === 1 ? 3.5 : 1}
                    strokeDasharray={state === 1 ? undefined : '2 4'}
                    strokeLinecap="round"
                  />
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
                  <line
                    x1={x1 + 5}
                    y1={y}
                    x2={x2 - 5}
                    y2={y}
                    stroke="transparent"
                    strokeWidth="24"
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

          {/* Vertical edges */}
          {vEdges.map((row, r) =>
            row.map((state, c) => {
              const x = pad + c * cellPx;
              const y1 = pad + r * cellPx;
              const y2 = pad + (r + 1) * cellPx;
              const my = (y1 + y2) / 2;
              return (
                <g key={`v-${r}-${c}`}>
                  <line
                    x1={x}
                    y1={y1}
                    x2={x}
                    y2={y2}
                    stroke="currentColor"
                    className={
                      state === 1 ? 'text-ink-strong' : 'text-line-strong/60'
                    }
                    strokeWidth={state === 1 ? 3.5 : 1}
                    strokeDasharray={state === 1 ? undefined : '2 4'}
                    strokeLinecap="round"
                  />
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
                  <line
                    x1={x}
                    y1={y1 + 5}
                    x2={x}
                    y2={y2 - 5}
                    stroke="transparent"
                    strokeWidth="24"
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

          {/* Grid vertices */}
          {Array.from({ length: n + 1 }, (_, r) =>
            Array.from({ length: n + 1 }, (_, c) => {
              const over = evaluation.vertexOver[r][c];
              return (
                <circle
                  key={`vtx-${r}-${c}`}
                  cx={pad + c * cellPx}
                  cy={pad + r * cellPx}
                  r={over ? 4 : 2.3}
                  style={{
                    fill: over ? 'var(--danger-icon)' : 'var(--text-strong)',
                  }}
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
