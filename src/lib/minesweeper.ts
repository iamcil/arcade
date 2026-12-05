import type { CellState } from '../types/game';

const NEIGHBOR_DELTAS = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
] as const;

export function inBounds(rows: number, cols: number, r: number, c: number): boolean {
  return r >= 0 && r < rows && c >= 0 && c < cols;
}

export function getNeighbors(rows: number, cols: number, r: number, c: number): Array<[number, number]> {
  const result: Array<[number, number]> = [];
  for (const [dr, dc] of NEIGHBOR_DELTAS) {
    const nr = r + dr;
    const nc = c + dc;
    if (inBounds(rows, cols, nr, nc)) {
      result.push([nr, nc]);
    }
  }
  return result;
}

export function createEmptyBoard(rows: number, cols: number): CellState[][] {
  return Array.from({ length: rows }, (_, row) =>
    Array.from({ length: cols }, (_, col) => ({
      row,
      col,
      isMine: false,
      isRevealed: false,
      isFlagged: false,
      isQuestion: false,
      isExploded: false,
      isWrongFlag: false,
      adjacentMines: 0,
    }))
  );
}

export function cloneBoard(board: CellState[][]): CellState[][] {
  return board.map((row) => row.map((cell) => ({ ...cell })));
}

export function placeMines(
  board: CellState[][],
  mineCount: number,
  safeRow: number,
  safeCol: number
): CellState[][] {
  const rows = board.length;
  const cols = board[0]?.length ?? 0;
  const next = cloneBoard(board);

  const safeZone = new Set<string>();
  safeZone.add(`${safeRow},${safeCol}`);

  if (rows * cols - mineCount >= 9) {
    for (const [nr, nc] of getNeighbors(rows, cols, safeRow, safeCol)) {
      safeZone.add(`${nr},${nc}`);
    }
  }

  const candidates: Array<[number, number]> = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!safeZone.has(`${r},${c}`)) {
        candidates.push([r, c]);
      }
    }
  }

  // Fisher-Yates shuffle
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  const placed = Math.min(mineCount, candidates.length);
  for (let i = 0; i < placed; i++) {
    const [r, c] = candidates[i];
    next[r][c].isMine = true;
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (next[r][c].isMine) continue;
      let count = 0;
      for (const [nr, nc] of getNeighbors(rows, cols, r, c)) {
        if (next[nr][nc].isMine) count++;
      }
      next[r][c].adjacentMines = count;
    }
  }

  return next;
}

export function computeThreeBv(board: CellState[][]): number {
  const rows = board.length;
  const cols = board[0]?.length ?? 0;
  const visited = Array.from({ length: rows }, () => Array(cols).fill(false));
  let threeBv = 0;

  // 1. Count zero-openings and mark all cells uncovered by clicking each zero-opening
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = board[r][c];
      if (cell.isMine || cell.adjacentMines !== 0 || visited[r][c]) continue;

      threeBv++;
      const queue: Array<[number, number]> = [[r, c]];
      visited[r][c] = true;

      while (queue.length > 0) {
        const [cr, cc] = queue.shift()!;
        for (const [nr, nc] of getNeighbors(rows, cols, cr, cc)) {
          if (visited[nr][nc] || board[nr][nc].isMine) continue;
          visited[nr][nc] = true;
          if (board[nr][nc].adjacentMines === 0) {
            queue.push([nr, nc]);
          }
        }
      }
    }
  }

  // 2. Count remaining non-mine cells not covered by any zero-opening
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!board[r][c].isMine && !visited[r][c]) {
        threeBv++;
      }
    }
  }

  return threeBv;
}

export function countFlags(board: CellState[][]): number {
  let flags = 0;
  for (const row of board) {
    for (const cell of row) {
      if (cell.isFlagged) flags++;
    }
  }
  return flags;
}

export function countRevealed(board: CellState[][]): number {
  let revealed = 0;
  for (const row of board) {
    for (const cell of row) {
      if (cell.isRevealed && !cell.isMine) revealed++;
    }
  }
  return revealed;
}

export function countTotalMines(board: CellState[][]): number {
  let mines = 0;
  for (const row of board) {
    for (const cell of row) {
      if (cell.isMine) mines++;
    }
  }
  return mines;
}

function finalizeWin(board: CellState[][]): void {
  for (const row of board) {
    for (const cell of row) {
      if (cell.isMine && !cell.isFlagged) {
        cell.isFlagged = true;
        cell.isQuestion = false;
      }
    }
  }
}

function finalizeLoss(board: CellState[][], explodedCoords: Array<[number, number]>): void {
  const explodedSet = new Set(explodedCoords.map(([r, c]) => `${r},${c}`));
  for (const row of board) {
    for (const cell of row) {
      if (explodedSet.has(`${cell.row},${cell.col}`)) {
        cell.isExploded = true;
        cell.isRevealed = true;
      } else if (cell.isMine && !cell.isFlagged) {
        cell.isRevealed = true;
      } else if (!cell.isMine && cell.isFlagged) {
        cell.isWrongFlag = true;
      }
    }
  }
}

export interface RevealOutcome {
  board: CellState[][];
  status: 'playing' | 'won' | 'lost';
  revealedDelta: number;
}

function floodRevealCells(
  board: CellState[][],
  starts: Array<[number, number]>
): { revealedDelta: number; exploded: Array<[number, number]> } {
  const rows = board.length;
  const cols = board[0]?.length ?? 0;
  const queue: Array<[number, number]> = [];
  const exploded: Array<[number, number]> = [];
  let revealedDelta = 0;

  for (const [r, c] of starts) {
    const cell = board[r][c];
    if (cell.isRevealed || cell.isFlagged) continue;
    if (cell.isMine) {
      exploded.push([r, c]);
    } else {
      cell.isRevealed = true;
      cell.isQuestion = false;
      revealedDelta++;
      if (cell.adjacentMines === 0) {
        queue.push([r, c]);
      }
    }
  }

  if (exploded.length > 0) {
    return { revealedDelta, exploded };
  }

  while (queue.length > 0) {
    const [cr, cc] = queue.shift()!;
    for (const [nr, nc] of getNeighbors(rows, cols, cr, cc)) {
      const neighbor = board[nr][nc];
      if (neighbor.isRevealed || neighbor.isFlagged || neighbor.isMine) continue;
      neighbor.isRevealed = true;
      neighbor.isQuestion = false;
      revealedDelta++;
      if (neighbor.adjacentMines === 0) {
        queue.push([nr, nc]);
      }
    }
  }

  return { revealedDelta, exploded };
}

export function revealCell(board: CellState[][], row: number, col: number): RevealOutcome {
  const target = board[row]?.[col];
  if (!target || target.isRevealed || target.isFlagged) {
    return { board, status: 'playing', revealedDelta: 0 };
  }

  const next = cloneBoard(board);
  const { revealedDelta, exploded } = floodRevealCells(next, [[row, col]]);

  if (exploded.length > 0) {
    finalizeLoss(next, exploded);
    return { board: next, status: 'lost', revealedDelta };
  }

  const totalCells = next.length * (next[0]?.length ?? 0);
  const totalMines = countTotalMines(next);
  const safeCells = totalCells - totalMines;
  if (countRevealed(next) >= safeCells) {
    finalizeWin(next);
    return { board: next, status: 'won', revealedDelta };
  }

  return { board: next, status: 'playing', revealedDelta };
}

export function toggleFlagCell(
  board: CellState[][],
  row: number,
  col: number,
  allowQuestion: boolean
): { board: CellState[][]; changed: boolean; isNowFlagged: boolean } {
  const target = board[row]?.[col];
  if (!target || target.isRevealed) {
    return { board, changed: false, isNowFlagged: false };
  }

  const next = cloneBoard(board);
  const cell = next[row][col];

  if (!cell.isFlagged && !cell.isQuestion) {
    cell.isFlagged = true;
  } else if (cell.isFlagged) {
    cell.isFlagged = false;
    cell.isQuestion = allowQuestion;
  } else {
    cell.isQuestion = false;
  }

  return { board: next, changed: true, isNowFlagged: cell.isFlagged };
}

export function chordCell(board: CellState[][], row: number, col: number): RevealOutcome {
  const rows = board.length;
  const cols = board[0]?.length ?? 0;
  const target = board[row]?.[col];
  if (!target || !target.isRevealed || target.adjacentMines === 0) {
    return { board, status: 'playing', revealedDelta: 0 };
  }

  const neighbors = getNeighbors(rows, cols, row, col);
  let adjacentFlags = 0;
  const toReveal: Array<[number, number]> = [];

  for (const [nr, nc] of neighbors) {
    const n = board[nr][nc];
    if (n.isFlagged) {
      adjacentFlags++;
    } else if (!n.isRevealed) {
      toReveal.push([nr, nc]);
    }
  }

  if (adjacentFlags !== target.adjacentMines || toReveal.length === 0) {
    return { board, status: 'playing', revealedDelta: 0 };
  }

  const next = cloneBoard(board);
  const { revealedDelta, exploded } = floodRevealCells(next, toReveal);

  if (exploded.length > 0) {
    finalizeLoss(next, exploded);
    return { board: next, status: 'lost', revealedDelta };
  }

  const totalCells = rows * cols;
  const totalMines = countTotalMines(next);
  if (countRevealed(next) >= totalCells - totalMines) {
    finalizeWin(next);
    return { board: next, status: 'won', revealedDelta };
  }

  return { board: next, status: 'playing', revealedDelta };
}

export function getChordPreviewCoords(
  board: CellState[][],
  row: number,
  col: number
): Set<string> {
  const result = new Set<string>();
  const rows = board.length;
  const cols = board[0]?.length ?? 0;
  const cell = board[row]?.[col];
  if (!cell || !cell.isRevealed || cell.adjacentMines === 0) return result;

  for (const [nr, nc] of getNeighbors(rows, cols, row, col)) {
    const n = board[nr][nc];
    if (!n.isRevealed && !n.isFlagged) {
      result.add(`${nr},${nc}`);
    }
  }
  return result;
}
