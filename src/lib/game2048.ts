export type Direction2048 = 'up' | 'down' | 'left' | 'right';

export type Grid2048 = number[][];

export function createEmpty2048Grid(): Grid2048 {
  return Array.from({ length: 4 }, () => Array(4).fill(0));
}

export function clone2048Grid(grid: Grid2048): Grid2048 {
  return grid.map((row) => [...row]);
}

export function spawnTile2048(grid: Grid2048): Grid2048 {
  const empty: Array<[number, number]> = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (grid[r][c] === 0) empty.push([r, c]);
    }
  }
  if (empty.length === 0) return grid;
  const [r, c] = empty[Math.floor(Math.random() * empty.length)];
  const next = clone2048Grid(grid);
  next[r][c] = Math.random() < 0.9 ? 2 : 4;
  return next;
}

export function createInitial2048Grid(): Grid2048 {
  return spawnTile2048(spawnTile2048(createEmpty2048Grid()));
}

function slideLineLeft(line: number[]): { result: number[]; score: number; changed: boolean } {
  const nonZero = line.filter((n) => n !== 0);
  const merged: number[] = [];
  let score = 0;

  for (let i = 0; i < nonZero.length; i++) {
    if (i + 1 < nonZero.length && nonZero[i] === nonZero[i + 1]) {
      const val = nonZero[i] * 2;
      merged.push(val);
      score += val;
      i++;
    } else {
      merged.push(nonZero[i]);
    }
  }

  while (merged.length < 4) {
    merged.push(0);
  }

  const changed = merged.some((val, idx) => val !== line[idx]);
  return { result: merged, score, changed };
}

export function move2048(
  grid: Grid2048,
  direction: Direction2048
): { grid: Grid2048; moved: boolean; scoreGained: number; reached2048: boolean } {
  let next = clone2048Grid(grid);
  let moved = false;
  let scoreGained = 0;

  if (direction === 'left' || direction === 'right') {
    for (let r = 0; r < 4; r++) {
      const row = direction === 'right' ? [...next[r]].reverse() : [...next[r]];
      const { result, score, changed } = slideLineLeft(row);
      if (changed) moved = true;
      scoreGained += score;
      next[r] = direction === 'right' ? result.reverse() : result;
    }
  } else {
    for (let c = 0; c < 4; c++) {
      const col = [next[0][c], next[1][c], next[2][c], next[3][c]];
      const oriented = direction === 'down' ? [...col].reverse() : col;
      const { result, score, changed } = slideLineLeft(oriented);
      if (changed) moved = true;
      scoreGained += score;
      const finalCol = direction === 'down' ? result.reverse() : result;
      for (let r = 0; r < 4; r++) {
        next[r][c] = finalCol[r];
      }
    }
  }

  if (moved) {
    next = spawnTile2048(next);
  }

  let reached2048 = false;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      if (next[r][c] >= 2048) reached2048 = true;
    }
  }

  return { grid: next, moved, scoreGained, reached2048 };
}

export function hasMoves2048(grid: Grid2048): boolean {
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const val = grid[r][c];
      if (val === 0) return true;
      if (r + 1 < 4 && grid[r + 1][c] === val) return true;
      if (c + 1 < 4 && grid[r][c + 1] === val) return true;
    }
  }
  return false;
}
