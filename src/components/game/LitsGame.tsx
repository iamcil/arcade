import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Pause, Play, RotateCcw, Square, Timer, X } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playFlagSound, playRevealSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { SelectDropdown, type SelectOption } from '../ui/SelectDropdown';
import { GameEndModal } from './GameEndModal';
import { formatTimeShort } from './MinesweeperGame';

interface LitsGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

type LitsSize = '8' | '10';
type TetrominoLetter = 'L' | 'I' | 'T' | 'S';
type LitsMark = 0 | 1 | 2; // 0 = empty, 1 = shaded, 2 = cross

interface LitsSession {
  size: LitsSize;
  regions: number[][];
  marks: LitsMark[][];
  elapsedMs: number;
  solved: boolean;
  paused: boolean;
}

function canonicalKey(cells: Array<[number, number]>): string {
  const minR = Math.min(...cells.map(([r]) => r));
  const minC = Math.min(...cells.map(([, c]) => c));
  return cells
    .map(([r, c]) => [r - minR, c - minC] as [number, number])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map(([r, c]) => `${r},${c}`)
    .join('|');
}

function classifyTetromino(
  cells: Array<[number, number]>
): TetrominoLetter | 'O' | null {
  if (cells.length !== 4) return null;

  // Verify orthogonal connectivity of the 4 cells
  const set = new Set(cells.map(([r, c]) => `${r},${c}`));
  const visited = new Set<string>([`${cells[0][0]},${cells[0][1]}`]);
  const queue: Array<[number, number]> = [cells[0]];
  while (queue.length > 0) {
    const [r, c] = queue.shift()!;
    for (const [dr, dc] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const k = `${r + dr},${c + dc}`;
      if (set.has(k) && !visited.has(k)) {
        visited.add(k);
        queue.push([r + dr, c + dc]);
      }
    }
  }
  if (visited.size !== 4) return null;

  const variants: string[] = [];
  let cur = cells.map(([r, c]) => [r, c] as [number, number]);
  for (let rot = 0; rot < 4; rot++) {
    variants.push(canonicalKey(cur));
    variants.push(canonicalKey(cur.map(([r, c]) => [r, -c] as [number, number])));
    cur = cur.map(([r, c]) => [c, -r] as [number, number]);
  }
  const canon = variants.sort()[0];

  if (canon === '0,0|0,1|0,2|0,3') return 'I';
  if (canon === '0,0|0,1|1,0|1,1') return 'O';
  if (canon === '0,0|0,1|0,2|1,1') return 'T';
  if (canon === '0,0|0,1|0,2|1,0') return 'L';
  if (canon === '0,0|0,1|1,1|1,2') return 'S';
  return null;
}

function generateRegions(n: number): number[][] {
  const numRegions = n === 8 ? 11 : 17;
  const grid = Array.from({ length: n }, () => Array(n).fill(-1));
  const frontier: Array<{ r: number; c: number; id: number }> = [];

  const allCoords: Array<[number, number]> = [];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) allCoords.push([r, c]);
  }
  for (let i = allCoords.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [allCoords[i], allCoords[j]] = [allCoords[j], allCoords[i]];
  }

  for (let id = 0; id < numRegions; id++) {
    const [r, c] = allCoords[id];
    grid[r][c] = id;
    frontier.push({ r, c, id });
  }

  while (frontier.length > 0) {
    const idx = Math.floor(Math.random() * frontier.length);
    const { r, c, id } = frontier[idx];
    const neighbors = [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]
      .map(([dr, dc]) => [r + dr, c + dc] as [number, number])
      .filter(([nr, nc]) => nr >= 0 && nr < n && nc >= 0 && nc < n && grid[nr][nc] === -1);

    if (neighbors.length === 0) {
      frontier.splice(idx, 1);
      continue;
    }

    const [nr, nc] = neighbors[Math.floor(Math.random() * neighbors.length)];
    grid[nr][nc] = id;
    frontier.push({ r: nr, c: nc, id });
  }

  // Merge regions smaller than 4 cells (or without valid L/I/T/S placements) into smallest neighbor
  let changed = true;
  while (changed) {
    changed = false;
    const counts = new Map<number, Array<[number, number]>>();
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const id = grid[r][c];
        if (!counts.has(id)) counts.set(id, []);
        counts.get(id)!.push([r, c]);
      }
    }

    for (const [id, cells] of counts.entries()) {
      const needsMerge =
        cells.length < 4 ||
        (cells.length === 4 && classifyTetromino(cells) === 'O');
      if (!needsMerge) continue;

      let bestNeighbor: number | null = null;
      let bestSize = Infinity;
      for (const [r, c] of cells) {
        for (const [dr, dc] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1],
        ]) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < n && nc >= 0 && nc < n && grid[nr][nc] !== id) {
            const nbId = grid[nr][nc];
            const nbSize = counts.get(nbId)?.length ?? Infinity;
            if (nbSize < bestSize) {
              bestSize = nbSize;
              bestNeighbor = nbId;
            }
          }
        }
      }
      if (bestNeighbor !== null) {
        for (const [cr, cc] of cells) grid[cr][cc] = bestNeighbor;
        changed = true;
        break;
      }
    }
  }

  // Renumber sequentially 0..k-1
  const remap = new Map<number, number>();
  let nextId = 0;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const old = grid[r][c];
      if (!remap.has(old)) remap.set(old, nextId++);
      grid[r][c] = remap.get(old)!;
    }
  }

  return grid;
}

interface Placement {
  cells: Array<[number, number]>;
  letter: TetrominoLetter;
}

function getRegionPlacements(cells: Array<[number, number]>): Placement[] {
  if (cells.length < 4) return [];
  const results: Placement[] = [];
  const k = cells.length;
  const posToIdx = new Map<string, number>();
  for (let i = 0; i < k; i++) {
    posToIdx.set(`${cells[i][0]},${cells[i][1]}`, i);
  }
  const adj: number[][] = Array.from({ length: k }, () => []);
  for (let i = 0; i < k; i++) {
    const [r, c] = cells[i];
    for (const [dr, dc] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const nb = posToIdx.get(`${r + dr},${c + dc}`);
      if (nb !== undefined) adj[i].push(nb);
    }
  }

  const seenSubsets = new Set<string>();
  const expand = (start: number, chosen: number[], chosenSet: Set<number>) => {
    if (chosen.length === 4) {
      const key = [...chosen].sort((a, b) => a - b).join(',');
      if (seenSubsets.has(key)) return;
      seenSubsets.add(key);
      const quad = chosen.map((idx) => cells[idx]);
      const kind = classifyTetromino(quad);
      if (kind && kind !== 'O') {
        results.push({ cells: quad, letter: kind });
      }
      return;
    }

    const frontier = new Set<number>();
    for (const u of chosen) {
      for (const nb of adj[u]) {
        if (nb > start && !chosenSet.has(nb)) {
          frontier.add(nb);
        }
      }
    }
    for (const nb of frontier) {
      chosen.push(nb);
      chosenSet.add(nb);
      expand(start, chosen, chosenSet);
      chosenSet.delete(nb);
      chosen.pop();
    }
  };

  for (let start = 0; start < k; start++) {
    expand(start, [start], new Set([start]));
  }

  return results;
}

function canSolveLitsRegions(regions: number[][]): boolean {
  const n = regions.length;
  const byRegion = new Map<number, Array<[number, number]>>();
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const id = regions[r][c];
      if (!byRegion.has(id)) byRegion.set(id, []);
      byRegion.get(id)!.push([r, c]);
    }
  }

  const regionIds = Array.from(byRegion.keys());
  const idToIdx = new Map(regionIds.map((id, idx) => [id, idx]));
  const placementsByRegion = regionIds.map((id) =>
    getRegionPlacements(byRegion.get(id)!)
  );
  if (placementsByRegion.some((list) => list.length === 0)) return false;

  // Build region adjacency graph for connected ordering
  const regionAdj: Array<Set<number>> = regionIds.map(() => new Set());
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const a = idToIdx.get(regions[r][c])!;
      if (r + 1 < n) {
        const b = idToIdx.get(regions[r + 1][c])!;
        if (a !== b) {
          regionAdj[a].add(b);
          regionAdj[b].add(a);
        }
      }
      if (c + 1 < n) {
        const b = idToIdx.get(regions[r][c + 1])!;
        if (a !== b) {
          regionAdj[a].add(b);
          regionAdj[b].add(a);
        }
      }
    }
  }

  // Connected MRV ordering: pick smallest region first, then expand to adjacent smallest regions
  const order: number[] = [];
  const usedOrder = new Set<number>();
  let first = 0;
  for (let i = 1; i < regionIds.length; i++) {
    if (placementsByRegion[i].length < placementsByRegion[first].length) first = i;
  }
  order.push(first);
  usedOrder.add(first);
  while (order.length < regionIds.length) {
    let best = -1;
    for (const u of order) {
      for (const v of regionAdj[u]) {
        if (!usedOrder.has(v)) {
          if (best === -1 || placementsByRegion[v].length < placementsByRegion[best].length) {
            best = v;
          }
        }
      }
    }
    if (best === -1) {
      for (let i = 0; i < regionIds.length; i++) {
        if (!usedOrder.has(i)) {
          if (best === -1 || placementsByRegion[i].length < placementsByRegion[best].length) {
            best = i;
          }
        }
      }
    }
    order.push(best);
    usedOrder.add(best);
  }

  const shaded = Array.from({ length: n }, () => Array(n).fill(false));
  const placedRegion = Array(regionIds.length).fill(false);
  const cellLetter: Array<Array<TetrominoLetter | null>> = Array.from(
    { length: n },
    () => Array<TetrominoLetter | null>(n).fill(null)
  );

  let steps = 0;
  const MAX_STEPS = 25000;

  const createsTwoByTwo = (r: number, c: number): boolean => {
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
        shaded[br][bc] &&
        shaded[br + 1][bc] &&
        shaded[br][bc + 1] &&
        shaded[br + 1][bc + 1]
      ) {
        return true;
      }
    }
    return false;
  };

  const canStillConnectAllShaded = (): boolean => {
    let start: [number, number] | null = null;
    let totalShaded = 0;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (shaded[r][c]) {
          totalShaded++;
          if (!start) start = [r, c];
        }
      }
    }
    if (!start) return true;
    const vis = Array.from({ length: n }, () => Array(n).fill(false));
    const q: Array<[number, number]> = [start];
    vis[start[0]][start[1]] = true;
    let seenShaded = 0;
    while (q.length > 0) {
      const [r, c] = q.shift()!;
      if (shaded[r][c]) seenShaded++;
      for (const [dr, dc] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= n || nc < 0 || nc >= n || vis[nr][nc]) continue;
        const regIdx = idToIdx.get(regions[nr][nc])!;
        if (shaded[nr][nc] || !placedRegion[regIdx]) {
          vis[nr][nc] = true;
          q.push([nr, nc]);
        }
      }
    }
    return seenShaded === totalShaded;
  };

  const dfs = (depth: number): boolean => {
    if (steps++ > MAX_STEPS) return false;
    if (depth === order.length) {
      return canStillConnectAllShaded();
    }

    const rIdx = order[depth];
    const rId = regionIds[rIdx];
    const placements = placementsByRegion[rIdx];
    placedRegion[rIdx] = true;

    for (const p of placements) {
      // Check same-letter orthogonal neighbors across region borders
      let conflict = false;
      for (const [r, c] of p.cells) {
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
            regions[nr][nc] !== rId &&
            cellLetter[nr][nc] === p.letter
          ) {
            conflict = true;
            break;
          }
        }
        if (conflict) break;
      }
      if (conflict) continue;

      for (const [r, c] of p.cells) {
        shaded[r][c] = true;
        cellLetter[r][c] = p.letter;
      }

      const twoByTwo = p.cells.some(([r, c]) => createsTwoByTwo(r, c));
      if (!twoByTwo && canStillConnectAllShaded() && dfs(depth + 1)) {
        return true;
      }

      for (const [r, c] of p.cells) {
        shaded[r][c] = false;
        cellLetter[r][c] = null;
      }
    }

    placedRegion[rIdx] = false;
    return false;
  };

  return dfs(0);
}

const FALLBACK_8X8: number[][] = [
  [0, 1, 1, 1, 2, 2, 2, 3],
  [0, 1, 1, 1, 2, 2, 2, 3],
  [0, 0, 1, 4, 4, 3, 3, 3],
  [0, 0, 0, 4, 4, 3, 3, 3],
  [0, 5, 5, 4, 4, 3, 3, 3],
  [6, 5, 5, 5, 4, 3, 7, 7],
  [6, 6, 8, 8, 8, 7, 7, 7],
  [6, 8, 8, 8, 8, 8, 7, 7],
];

const FALLBACK_10X10: number[][] = [
  [0, 0, 1, 1, 1, 1, 1, 2, 2, 2],
  [0, 0, 1, 3, 3, 3, 3, 3, 3, 2],
  [4, 0, 0, 3, 3, 5, 6, 6, 2, 2],
  [4, 4, 4, 5, 5, 5, 6, 6, 6, 6],
  [7, 7, 4, 8, 8, 5, 5, 6, 6, 9],
  [7, 7, 4, 8, 8, 8, 5, 9, 9, 9],
  [7, 7, 4, 10, 8, 8, 11, 9, 9, 12],
  [13, 13, 13, 10, 10, 11, 11, 12, 12, 12],
  [13, 13, 11, 11, 10, 11, 11, 12, 12, 12],
  [13, 11, 11, 11, 11, 11, 11, 12, 12, 12],
];

function generateLitsPuzzle(n: number): number[][] {
  for (let attempt = 0; attempt < 120; attempt++) {
    const candidate = generateRegions(n);
    if (canSolveLitsRegions(candidate)) {
      return candidate;
    }
  }
  return (n === 8 ? FALLBACK_8X8 : FALLBACK_10X10).map((r) => [...r]);
}

function createEmptyMarks(n: number): LitsMark[][] {
  return Array.from({ length: n }, () => Array<LitsMark>(n).fill(0));
}

function evaluateLits(regions: number[][], marks: LitsMark[][]): {
  violations: boolean[][];
  completedRegions: Set<number>;
  solved: boolean;
  disconnectedWarning: boolean;
} {
  const n = regions.length;
  const shaded = marks.map((row) => row.map((m) => m === 1));
  const violations = Array.from({ length: n }, () => Array(n).fill(false));

  // 1. Check 2x2 shaded blocks
  let has2x2 = false;
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      if (
        shaded[r][c] &&
        shaded[r + 1][c] &&
        shaded[r][c + 1] &&
        shaded[r + 1][c + 1]
      ) {
        has2x2 = true;
        violations[r][c] = true;
        violations[r + 1][c] = true;
        violations[r][c + 1] = true;
        violations[r + 1][c + 1] = true;
      }
    }
  }

  // 2. Group shaded cells by region
  const allRegionIds = new Set<number>();
  const shadedByRegion = new Map<number, Array<[number, number]>>();
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const id = regions[r][c];
      allRegionIds.add(id);
      if (!shadedByRegion.has(id)) shadedByRegion.set(id, []);
      if (shaded[r][c]) shadedByRegion.get(id)!.push([r, c]);
    }
  }

  const regionShape = new Map<number, TetrominoLetter>();
  let allRegionsValid = true;

  for (const id of allRegionIds) {
    const cells = shadedByRegion.get(id) ?? [];
    if (cells.length > 4) {
      allRegionsValid = false;
      for (const [r, c] of cells) violations[r][c] = true;
    } else if (cells.length === 4) {
      const shape = classifyTetromino(cells);
      if (!shape || shape === 'O') {
        allRegionsValid = false;
        for (const [r, c] of cells) violations[r][c] = true;
      } else {
        regionShape.set(id, shape);
      }
    } else {
      allRegionsValid = false;
    }
  }

  // 3. Check adjacent regions sharing the same tetromino letter
  let hasSameAdjacent = false;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!shaded[r][c]) continue;
      const rId = regions[r][c];
      const shapeA = regionShape.get(rId);
      if (!shapeA) continue;

      for (const [dr, dc] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= n || nc < 0 || nc >= n || !shaded[nr][nc]) continue;
        const nId = regions[nr][nc];
        if (nId !== rId && regionShape.get(nId) === shapeA) {
          hasSameAdjacent = true;
          for (const [vr, vc] of shadedByRegion.get(rId) ?? []) violations[vr][vc] = true;
          for (const [vr, vc] of shadedByRegion.get(nId) ?? []) violations[vr][vc] = true;
        }
      }
    }
  }

  const completedRegions = new Set<number>();
  for (const id of regionShape.keys()) {
    const cells = shadedByRegion.get(id) ?? [];
    if (cells.length === 4 && !cells.some(([r, c]) => violations[r][c])) {
      completedRegions.add(id);
    }
  }

  // 4. Connectivity of all shaded cells
  let totalShaded = 0;
  let start: [number, number] | null = null;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (shaded[r][c]) {
        totalShaded++;
        if (!start) start = [r, c];
      }
    }
  }

  let connected = false;
  if (start) {
    const vis = Array.from({ length: n }, () => Array(n).fill(false));
    const queue: Array<[number, number]> = [start];
    vis[start[0]][start[1]] = true;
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
        if (nr >= 0 && nr < n && nc >= 0 && nc < n && shaded[nr][nc] && !vis[nr][nc]) {
          vis[nr][nc] = true;
          queue.push([nr, nc]);
        }
      }
    }
    connected = seen === totalShaded;
  }

  const solved = allRegionsValid && !has2x2 && !hasSameAdjacent && connected;
  const disconnectedWarning = allRegionsValid && !has2x2 && !hasSameAdjacent && !connected;

  return { violations, completedRegions, solved, disconnectedWarning };
}

export function LitsGame({ hideStats, fullscreen }: LitsGameProps) {
  const saved = useRef(loadGameSession<LitsSession>('lits')).current;

  const initialSize: LitsSize =
    saved?.size === '8' || saved?.size === '10' ? saved.size : '8';
  const initialN = Number(initialSize);

  const [size, setSize] = useState<LitsSize>(initialSize);
  const [regions, setRegions] = useState<number[][]>(() =>
    saved?.regions?.length === initialN && saved.regions[0]?.length === initialN
      ? saved.regions
      : generateLitsPuzzle(initialN)
  );
  const [marks, setMarks] = useState<LitsMark[][]>(() =>
    saved?.marks?.length === initialN && saved.marks[0]?.length === initialN
      ? saved.marks
      : createEmptyMarks(initialN)
  );
  const [tool, setTool] = useState<'shade' | 'cross'>('shade');
  const [elapsedMs, setElapsedMs] = useState<number>(saved?.elapsedMs ?? 0);
  const [solved, setSolved] = useState<boolean>(saved?.solved ?? false);
  const [paused, setPaused] = useState<boolean>(
    saved && !saved.solved && saved.elapsedMs > 0 ? true : false
  );
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.solved ?? false);

  const dragMarkRef = useRef<LitsMark | null>(null);
  const latestRef = useRef<LitsSession>({
    size,
    regions,
    marks,
    elapsedMs,
    solved,
    paused,
  });
  latestRef.current = { size, regions, marks, elapsedMs, solved, paused };

  useEffect(() => {
    saveGameSession('lits', latestRef.current);
  }, [size, regions, marks, elapsedMs, solved, paused]);

  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveGameSession('lits', {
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

  const evaluation = useMemo(() => evaluateLits(regions, marks), [regions, marks]);

  const startNewPuzzle = useCallback((nextSize: LitsSize) => {
    const n = Number(nextSize);
    setSize(nextSize);
    setRegions(generateLitsPuzzle(n));
    setMarks(createEmptyMarks(n));
    setElapsedMs(0);
    setPaused(false);
    setSolved(false);
    setEndModalOpen(false);
  }, []);

  const applyMark = useCallback(
    (r: number, c: number, mark: LitsMark) => {
      if (solved || paused) return;
      setMarks((prev) => {
        if (prev[r][c] === mark) return prev;
        const next = prev.map((row) => [...row]);
        next[r][c] = mark;
        if (evaluateLits(regions, next).solved) {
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
    [paused, regions, solved]
  );

  const handlePointerDown = (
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
    const desired: LitsMark =
      isRight || tool === 'cross'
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
  const sizeOptions: SelectOption<LitsSize>[] = [
    { value: '8', label: '8×8' },
    { value: '10', label: '10×10' },
  ];

  return (
    <div className="w-full max-w-[380px] flex flex-col items-center gap-4">
      {!fullscreen && (
        <div className="w-full flex items-center justify-between gap-3">
          {!hideStats ? (
            <div className="flex items-center gap-2.5 text-ink-strong">
              <Timer className="h-4 w-4 text-ink-subtle" strokeWidth={1.75} />
              <span className="font-mono tabular-nums text-base font-semibold">
                {formatTimeShort(elapsedMs)}
              </span>
              {evaluation.disconnectedWarning && !solved && (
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
              ariaLabel="Select LITS grid size"
              className="w-24"
            />

            <IconButton
              variant={tool === 'cross' ? 'solid' : 'outline'}
              size="lg"
              label={tool === 'cross' ? 'Shade mode' : 'Mark empty (×) mode'}
              onClick={() => setTool((t) => (t === 'shade' ? 'cross' : 'shade'))}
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
            const isViolating = evaluation.violations[r][c];
            const isCompleteRegion = evaluation.completedRegions.has(regId);

            const diffLeft = c > 0 && regions[r][c - 1] !== regId;
            const diffRight = c < n - 1 && regions[r][c + 1] !== regId;
            const diffTop = r > 0 && regions[r - 1][c] !== regId;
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

            const insetStyle = {
              paddingTop: diffTop || r === 0 ? '3px' : '1px',
              paddingBottom: diffBottom || r === n - 1 ? '3px' : '1px',
              paddingLeft: diffLeft || c === 0 ? '3px' : '1px',
              paddingRight: diffRight || c === n - 1 ? '3px' : '1px',
            };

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
                style={insetStyle}
                className={`relative flex items-center justify-center cursor-pointer bg-surface hover:bg-hover transition-colors duration-75 ${borderRight} ${borderBottom}`}
              >
                {mark === 1 && (
                  <span
                    className={`w-full h-full rounded-[3px] transition-colors duration-100 ${
                      isViolating
                        ? 'bg-danger border border-danger-line'
                        : isCompleteRegion
                          ? 'bg-accent'
                          : 'bg-hover-strong border border-dashed border-ink-faint'
                    }`}
                  />
                )}
                {mark === 2 && (
                  <X className="w-3.5 h-3.5 text-ink-faint" strokeWidth={2} />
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
