import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playFlagSound, playRevealSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { SelectDropdown, type SelectOption } from '../ui/SelectDropdown';
import { GameEndModal } from './GameEndModal';
import { formatTimeShort } from './MinesweeperGame';

interface HashiGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

type HashiSize = '7' | '9' | '11' | '13';

interface Island {
  id: number;
  r: number;
  c: number;
  target: number;
}

interface PotentialEdge {
  key: string;
  a: number; // smaller island id
  b: number; // larger island id
  dir: 'h' | 'v';
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

interface HashiSession {
  size: HashiSize;
  islands: Island[];
  bridges: Record<string, 1 | 2>;
  elapsedMs: number;
  solved: boolean;
  paused: boolean;
}

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`;
}

function segmentsCross(e1: PotentialEdge, e2: PotentialEdge): boolean {
  if (e1.dir === e2.dir) return false;
  const h = e1.dir === 'h' ? e1 : e2;
  const v = e1.dir === 'v' ? e1 : e2;
  return h.r1 > v.r1 && h.r1 < v.r2 && v.c1 > h.c1 && v.c1 < h.c2;
}

function computePotentialEdges(islands: Island[]): PotentialEdge[] {
  const edges: PotentialEdge[] = [];
  const byPos = new Map<string, Island>();
  let maxCoord = 12;
  for (const isl of islands) {
    byPos.set(`${isl.r},${isl.c}`, isl);
    maxCoord = Math.max(maxCoord, isl.r, isl.c);
  }

  for (const isl of islands) {
    // Look East
    for (let c = isl.c + 1; c <= maxCoord; c++) {
      const other = byPos.get(`${isl.r},${c}`);
      if (other) {
        if (other.c - isl.c >= 2) {
          edges.push({
            key: edgeKey(isl.id, other.id),
            a: Math.min(isl.id, other.id),
            b: Math.max(isl.id, other.id),
            dir: 'h',
            r1: isl.r,
            c1: isl.c,
            r2: other.r,
            c2: other.c,
          });
        }
        break;
      }
    }
    // Look South
    for (let r = isl.r + 1; r <= maxCoord; r++) {
      const other = byPos.get(`${r},${isl.c}`);
      if (other) {
        if (other.r - isl.r >= 2) {
          edges.push({
            key: edgeKey(isl.id, other.id),
            a: Math.min(isl.id, other.id),
            b: Math.max(isl.id, other.id),
            dir: 'v',
            r1: isl.r,
            c1: isl.c,
            r2: other.r,
            c2: other.c,
          });
        }
        break;
      }
    }
  }
  return edges;
}

function isHashiUnique(islands: Island[]): boolean {
  const edges = computePotentialEdges(islands);
  const nIsl = islands.length;
  const deg = Array(nIsl).fill(0);
  const edgeVal = Array(edges.length).fill(0);
  const islEdges: number[][] = Array.from({ length: nIsl }, () => []);
  edges.forEach((e, idx) => {
    islEdges[e.a].push(idx);
    islEdges[e.b].push(idx);
  });

  const cross = edges.map((e1, i) =>
    edges.map((e2, j) => (i === j ? false : segmentsCross(e1, e2)))
  );

  let sols = 0;
  let nodes = 0;
  const MAX_NODES = 15000;

  const isConnected = (): boolean => {
    const vis = Array(nIsl).fill(false);
    const q = [0];
    vis[0] = true;
    let seen = 0;
    while (q.length > 0) {
      const u = q.shift()!;
      seen++;
      for (const ei of islEdges[u]) {
        if (edgeVal[ei] <= 0) continue;
        const e = edges[ei];
        const v = e.a === u ? e.b : e.a;
        if (!vis[v]) {
          vis[v] = true;
          q.push(v);
        }
      }
    }
    return seen === nIsl;
  };

  const dfs = () => {
    if (sols >= 2 || nodes++ > MAX_NODES) return;

    let done = true;
    let pickEdge = -1;
    let minSlack = Infinity;

    for (let i = 0; i < nIsl; i++) {
      const rem = islands[i].target - deg[i];
      if (rem < 0) return;
      if (rem > 0) {
        done = false;
        let open = 0;
        let cand = -1;
        for (const ei of islEdges[i]) {
          if (edgeVal[ei] !== 0) continue;
          const e = edges[ei];
          const other = e.a === i ? e.b : e.a;
          if (deg[other] >= islands[other].target) continue;
          let blocked = false;
          for (let k = 0; k < edges.length; k++) {
            if (edgeVal[k] > 0 && cross[ei][k]) {
              blocked = true;
              break;
            }
          }
          if (!blocked) {
            open++;
            if (cand === -1) cand = ei;
          }
        }
        if (open * 2 < rem) return;
        const slack = open * 2 - rem;
        if (cand !== -1 && slack < minSlack) {
          minSlack = slack;
          pickEdge = cand;
          if (slack === 0) break;
        }
      }
    }

    if (done) {
      if (isConnected()) sols++;
      return;
    }
    if (pickEdge === -1) return;

    const e = edges[pickEdge];
    const maxK = Math.min(
      2,
      islands[e.a].target - deg[e.a],
      islands[e.b].target - deg[e.b]
    );
    for (let k = maxK; k >= 0; k--) {
      edgeVal[pickEdge] = k === 0 ? -1 : k;
      deg[e.a] += k;
      deg[e.b] += k;
      dfs();
      deg[e.a] -= k;
      deg[e.b] -= k;
      edgeVal[pickEdge] = 0;
      if (sols >= 2 || nodes > MAX_NODES) break;
    }
  };

  dfs();
  return nodes <= MAX_NODES && sols === 1;
}

function generateHashi(n: number): Island[] {
  const targetIslands = n === 7 ? 10 : n === 9 ? 15 : n === 11 ? 21 : 28;
  let validFallback: Island[] | null = null;

  for (let attempt = 0; attempt < 150; attempt++) {
    const islands: Array<{ id: number; r: number; c: number }> = [];
    const occupied = new Set<string>();
    const bridgeCells = new Set<string>();
    const solEdges: Array<{ edge: PotentialEdge; count: 1 | 2 }> = [];

    const hasIslandOrNeighbor = (r: number, c: number): boolean => {
      for (const [dr, dc] of [
        [0, 0],
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        if (occupied.has(`${r + dr},${c + dc}`)) return true;
      }
      return false;
    };

    const getBridgeIntermediateCells = (
      r1: number,
      c1: number,
      r2: number,
      c2: number
    ): Array<[number, number]> => {
      const cells: Array<[number, number]> = [];
      if (r1 === r2) {
        const minC = Math.min(c1, c2);
        const maxC = Math.max(c1, c2);
        for (let c = minC + 1; c < maxC; c++) cells.push([r1, c]);
      } else {
        const minR = Math.min(r1, r2);
        const maxR = Math.max(r1, r2);
        for (let r = minR + 1; r < maxR; r++) cells.push([r, c1]);
      }
      return cells;
    };

    const pathClearOfIslandsAndBridges = (
      r1: number,
      c1: number,
      r2: number,
      c2: number
    ): boolean => {
      const cells = getBridgeIntermediateCells(r1, c1, r2, c2);
      for (const [r, c] of cells) {
        const key = `${r},${c}`;
        if (occupied.has(key) || bridgeCells.has(key)) return false;
      }
      return true;
    };

    const startR = Math.floor(Math.random() * n);
    const startC = Math.floor(Math.random() * n);
    islands.push({ id: 0, r: startR, c: startC });
    occupied.add(`${startR},${startC}`);

    const dirs: Array<[number, number]> = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ];

    let fails = 0;
    while (islands.length < targetIslands && fails < 160) {
      const from = islands[Math.floor(Math.random() * islands.length)];
      const [dr, dc] = dirs[Math.floor(Math.random() * dirs.length)];
      const step = 2 + Math.floor(Math.random() * Math.max(2, n - 3));
      const nr = from.r + dr * step;
      const nc = from.c + dc * step;

      if (nr < 0 || nr >= n || nc < 0 || nc >= n) {
        fails++;
        continue;
      }
      if (hasIslandOrNeighbor(nr, nc) || bridgeCells.has(`${nr},${nc}`)) {
        fails++;
        continue;
      }
      if (!pathClearOfIslandsAndBridges(from.r, from.c, nr, nc)) {
        fails++;
        continue;
      }

      const candidateEdge: PotentialEdge = {
        key: edgeKey(from.id, islands.length),
        a: from.id,
        b: islands.length,
        dir: from.r === nr ? 'h' : 'v',
        r1: Math.min(from.r, nr),
        c1: Math.min(from.c, nc),
        r2: Math.max(from.r, nr),
        c2: Math.max(from.c, nc),
      };

      if (solEdges.some((se) => segmentsCross(se.edge, candidateEdge))) {
        fails++;
        continue;
      }

      const newId = islands.length;
      islands.push({ id: newId, r: nr, c: nc });
      occupied.add(`${nr},${nc}`);
      for (const [br, bc] of getBridgeIntermediateCells(from.r, from.c, nr, nc)) {
        bridgeCells.add(`${br},${bc}`);
      }
      solEdges.push({
        edge: candidateEdge,
        count: Math.random() < 0.45 ? 2 : 1,
      });
      fails = 0;
    }

    if (islands.length < 6) continue;

    // Optionally add a few non-crossing cycle edges for richer puzzles
    const builtIslands: Island[] = islands.map((i) => ({ ...i, target: 0 }));
    const allPotential = computePotentialEdges(builtIslands);
    const potentialMap = new Map(allPotential.map((pe) => [pe.key, pe]));
    const usedKeys = new Set(solEdges.map((s) => s.edge.key));

    for (const pe of allPotential) {
      if (usedKeys.has(pe.key)) continue;
      if (Math.random() > 0.25) continue;
      if (solEdges.some((se) => segmentsCross(se.edge, pe))) continue;
      if (!pathClearOfIslandsAndBridges(pe.r1, pe.c1, pe.r2, pe.c2)) continue;
      usedKeys.add(pe.key);
      for (const [br, bc] of getBridgeIntermediateCells(pe.r1, pe.c1, pe.r2, pe.c2)) {
        bridgeCells.add(`${br},${bc}`);
      }
      solEdges.push({ edge: pe, count: Math.random() < 0.35 ? 2 : 1 });
    }

    // Verify all solution edges are valid potential edges and non-crossing
    let graphValid = solEdges.every((se) => potentialMap.has(se.edge.key));
    for (let i = 0; i < solEdges.length && graphValid; i++) {
      for (let j = i + 1; j < solEdges.length; j++) {
        if (segmentsCross(solEdges[i].edge, solEdges[j].edge)) {
          graphValid = false;
          break;
        }
      }
    }
    if (!graphValid) continue;

    for (const se of solEdges) {
      builtIslands[se.edge.a].target += se.count;
      builtIslands[se.edge.b].target += se.count;
    }

    if (builtIslands.every((isl) => isl.target >= 1 && isl.target <= 8)) {
      if (!validFallback) validFallback = builtIslands;
      if (isHashiUnique(builtIslands)) {
        return builtIslands;
      }
    }
  }

  return (
    validFallback ?? [
      { id: 0, r: 0, c: 0, target: 2 },
      { id: 1, r: 0, c: 3, target: 4 },
      { id: 2, r: 0, c: 6, target: 2 },
      { id: 3, r: 3, c: 3, target: 4 },
      { id: 4, r: 6, c: 0, target: 2 },
      { id: 5, r: 6, c: 3, target: 4 },
      { id: 6, r: 6, c: 6, target: 2 },
    ]
  );
}

export function HashiGame({ hideStats, fullscreen }: HashiGameProps) {
  const saved = useRef(loadGameSession<HashiSession>('hashi')).current;

  const initialSize: HashiSize =
    saved?.size === '7' ||
    saved?.size === '9' ||
    saved?.size === '11' ||
    saved?.size === '13'
      ? saved.size
      : '7';
  const initialN = Number(initialSize);

  const [size, setSize] = useState<HashiSize>(initialSize);
  const [islands, setIslands] = useState<Island[]>(() =>
    saved?.islands?.length ? saved.islands : generateHashi(initialN)
  );
  const [bridges, setBridges] = useState<Record<string, 1 | 2>>(
    () => saved?.bridges ?? {}
  );
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number>(saved?.elapsedMs ?? 0);
  const [solved, setSolved] = useState<boolean>(saved?.solved ?? false);
  const [paused, setPaused] = useState<boolean>(
    saved && !saved.solved && saved.elapsedMs > 0 ? true : false
  );
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.solved ?? false);

  const latestRef = useRef<HashiSession>({
    size,
    islands,
    bridges,
    elapsedMs,
    solved,
    paused,
  });
  latestRef.current = { size, islands, bridges, elapsedMs, solved, paused };

  useEffect(() => {
    saveGameSession('hashi', latestRef.current);
  }, [size, islands, bridges, elapsedMs, solved, paused]);

  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveGameSession('hashi', {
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

  const potentialEdges = useMemo(() => computePotentialEdges(islands), [islands]);
  const edgeByKey = useMemo(() => {
    const m = new Map<string, PotentialEdge>();
    for (const pe of potentialEdges) m.set(pe.key, pe);
    return m;
  }, [potentialEdges]);

  const degrees = useMemo(() => {
    const map = new Map<number, number>();
    for (const isl of islands) map.set(isl.id, 0);
    for (const [k, count] of Object.entries(bridges)) {
      const edge = edgeByKey.get(k);
      if (!edge) continue;
      map.set(edge.a, (map.get(edge.a) ?? 0) + count);
      map.set(edge.b, (map.get(edge.b) ?? 0) + count);
    }
    return map;
  }, [bridges, edgeByKey, islands]);

  const checkSolved = useCallback(
    (nextBridges: Record<string, 1 | 2>): boolean => {
      const deg = new Map<number, number>();
      for (const isl of islands) deg.set(isl.id, 0);
      const adj = new Map<number, number[]>();
      for (const isl of islands) adj.set(isl.id, []);

      for (const [k, count] of Object.entries(nextBridges)) {
        const e = edgeByKey.get(k);
        if (!e || count <= 0) continue;
        deg.set(e.a, (deg.get(e.a) ?? 0) + count);
        deg.set(e.b, (deg.get(e.b) ?? 0) + count);
        adj.get(e.a)?.push(e.b);
        adj.get(e.b)?.push(e.a);
      }

      if (!islands.every((isl) => deg.get(isl.id) === isl.target)) return false;

      // Single connected component BFS
      const visited = new Set<number>([islands[0].id]);
      const queue = [islands[0].id];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        for (const nb of adj.get(cur) ?? []) {
          if (!visited.has(nb)) {
            visited.add(nb);
            queue.push(nb);
          }
        }
      }
      return visited.size === islands.length;
    },
    [edgeByKey, islands]
  );

  const cycleEdge = useCallback(
    (edge: PotentialEdge, reverse = false) => {
      if (solved || paused) return;
      const curCount: 0 | 1 | 2 = (bridges[edge.key] as 1 | 2 | undefined) ?? 0;

      const nextCount: 0 | 1 | 2 = reverse
        ? curCount === 0
          ? 2
          : curCount === 2
            ? 1
            : 0
        : curCount === 0
          ? 1
          : curCount === 1
            ? 2
            : 0;

      if (nextCount > 0) {
        const crosses = Object.keys(bridges).some((otherKey) => {
          const otherCount = bridges[otherKey] as 1 | 2 | undefined;
          if (!otherCount || otherKey === edge.key) return false;
          const other = edgeByKey.get(otherKey);
          return other ? segmentsCross(edge, other) : false;
        });
        if (crosses) {
          playFlagSound(false);
          return;
        }
      }

      const next = { ...bridges };
      if (nextCount === 0) {
        delete next[edge.key];
      } else {
        next[edge.key] = nextCount;
      }

      setBridges(next);
      if (checkSolved(next)) {
        setSolved(true);
        setEndModalOpen(true);
        playWinSound();
      } else {
        playRevealSound(nextCount === 2);
      }
    },
    [bridges, checkSolved, edgeByKey, paused, solved]
  );

  const handleIslandClick = useCallback(
    (id: number) => {
      if (solved || paused) return;
      if (selectedId === null) {
        setSelectedId(id);
        return;
      }
      if (selectedId === id) {
        setSelectedId(null);
        return;
      }
      const key = edgeKey(selectedId, id);
      const edge = edgeByKey.get(key);
      if (edge) {
        cycleEdge(edge);
        setSelectedId(null);
      } else {
        setSelectedId(id);
      }
    },
    [cycleEdge, edgeByKey, paused, selectedId, solved]
  );

  const startNewPuzzle = useCallback((nextSize: HashiSize) => {
    setSize(nextSize);
    setIslands(generateHashi(Number(nextSize)));
    setBridges({});
    setSelectedId(null);
    setElapsedMs(0);
    setPaused(false);
    setSolved(false);
    setEndModalOpen(false);
  }, []);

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
        if (selectedId !== null) {
          setSelectedId(null);
          return;
        }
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
  }, [endModalOpen, paused, selectedId, size, solved, startNewPuzzle]);

  const n = Number(size);
  const cellPx = 40;
  const viewBoxSize = n * cellPx;

  const sizeOptions: SelectOption<HashiSize>[] = [
    { value: '7', label: '7×7' },
    { value: '9', label: '9×9' },
    { value: '11', label: '11×11' },
    { value: '13', label: '13×13' },
  ];

  const neighborIds = useMemo(() => {
    const set = new Set<number>();
    if (selectedId === null) return set;
    for (const pe of potentialEdges) {
      if (pe.a === selectedId) set.add(pe.b);
      else if (pe.b === selectedId) set.add(pe.a);
    }
    return set;
  }, [potentialEdges, selectedId]);

  const allTargetsMet = islands.every(
    (isl) => (degrees.get(isl.id) ?? 0) === isl.target
  );

  return (
    <div
      className={`w-full ${
        n >= 13 ? 'max-w-[430px]' : 'max-w-[390px]'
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
              {allTargetsMet && !solved && (
                <span className="text-xs text-danger-icon font-medium">
                  Connect all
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
              ariaLabel="Select Hashi grid size"
              className="w-24"
            />

            <IconButton
              variant="outline"
              size="lg"
              label="Clear bridges"
              disabled={solved}
              onClick={() => {
                setBridges({});
                setSelectedId(null);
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
        <svg
          viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
          className="w-full h-full block"
        >
          {/* Subtle dot/grid background */}
          {Array.from({ length: n }, (_, i) => {
            const pos = (i + 0.5) * cellPx;
            return (
              <g key={i}>
                <line
                  x1={0}
                  y1={pos}
                  x2={viewBoxSize}
                  y2={pos}
                  stroke="currentColor"
                  className="text-line-subtle"
                  strokeWidth="0.75"
                  strokeDasharray="2 3"
                />
                <line
                  x1={pos}
                  y1={0}
                  x2={pos}
                  y2={viewBoxSize}
                  stroke="currentColor"
                  className="text-line-subtle"
                  strokeWidth="0.75"
                  strokeDasharray="2 3"
                />
              </g>
            );
          })}

          {/* Clickable corridors + rendered bridges */}
          {potentialEdges.map((edge) => {
            const x1 = (edge.c1 + 0.5) * cellPx;
            const y1 = (edge.r1 + 0.5) * cellPx;
            const x2 = (edge.c2 + 0.5) * cellPx;
            const y2 = (edge.r2 + 0.5) * cellPx;
            const count = bridges[edge.key] ?? 0;

            return (
              <g key={edge.key}>
                {count === 1 && (
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="currentColor"
                    className="text-ink-strong"
                    strokeWidth="2.75"
                  />
                )}
                {count === 2 && (
                  <>
                    <line
                      x1={edge.dir === 'h' ? x1 : x1 - 3.5}
                      y1={edge.dir === 'h' ? y1 - 3.5 : y1}
                      x2={edge.dir === 'h' ? x2 : x2 - 3.5}
                      y2={edge.dir === 'h' ? y2 - 3.5 : y2}
                      stroke="currentColor"
                      className="text-ink-strong"
                      strokeWidth="2.5"
                    />
                    <line
                      x1={edge.dir === 'h' ? x1 : x1 + 3.5}
                      y1={edge.dir === 'h' ? y1 + 3.5 : y1}
                      x2={edge.dir === 'h' ? x2 : x2 + 3.5}
                      y2={edge.dir === 'h' ? y2 + 3.5 : y2}
                      stroke="currentColor"
                      className="text-ink-strong"
                      strokeWidth="2.5"
                    />
                  </>
                )}
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="transparent"
                  strokeWidth="26"
                  className="cursor-pointer touch-manipulation"
                  onClick={() => {
                    setSelectedId(null);
                    cycleEdge(edge, false);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setSelectedId(null);
                    cycleEdge(edge, true);
                  }}
                />
              </g>
            );
          })}

          {/* Islands */}
          {islands.map((isl) => {
            const cx = (isl.c + 0.5) * cellPx;
            const cy = (isl.r + 0.5) * cellPx;
            const deg = degrees.get(isl.id) ?? 0;
            const isSatisfied = deg === isl.target;
            const isOver = deg > isl.target;
            const isSelected = selectedId === isl.id;
            const isNeighbor = neighborIds.has(isl.id);
            const radius = n >= 13 ? 13 : n === 11 ? 14 : 15;

            return (
              <g
                key={isl.id}
                onClick={() => handleIslandClick(isl.id)}
                className="cursor-pointer touch-manipulation"
              >
                <circle
                  cx={cx}
                  cy={cy}
                  r={radius}
                  style={{ fill: 'var(--bg-surface)' }}
                />
                <circle
                  cx={cx}
                  cy={cy}
                  r={radius}
                  style={{
                    fill: isOver
                      ? 'var(--danger-bg)'
                      : isSatisfied || isSelected
                        ? 'var(--accent-bg)'
                        : isNeighbor
                          ? 'var(--bg-hover-strong)'
                          : 'var(--bg-surface)',
                    stroke: isOver
                      ? 'var(--danger-text-muted)'
                      : isSelected
                        ? 'var(--border-focus)'
                        : 'var(--border-strong)',
                  }}
                  strokeWidth={isSelected ? '2.5' : '1.75'}
                />
                <text
                  x={cx}
                  y={cy + 0.5}
                  textAnchor="middle"
                  dominantBaseline="central"
                  style={{
                    fill: isOver
                      ? 'var(--danger-text)'
                      : isSatisfied || isSelected
                        ? 'var(--accent-fg)'
                        : 'var(--text-strong)',
                  }}
                  className={`font-mono font-bold pointer-events-none select-none ${
                    n >= 13 ? 'text-xs' : 'text-sm'
                  }`}
                >
                  {isl.target}
                </text>
              </g>
            );
          })}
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
