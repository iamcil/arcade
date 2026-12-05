export type TetrominoType = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';

export interface ActivePiece {
  type: TetrominoType;
  matrix: number[][];
  row: number;
  col: number;
}

export const TETRIS_ROWS = 20;
export const TETRIS_COLS = 10;

export const SHAPES: Record<TetrominoType, number[][]> = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  O: [
    [1, 1],
    [1, 1],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
};

export function createEmptyTetrisBoard(): (TetrominoType | null)[][] {
  return Array.from({ length: TETRIS_ROWS }, () => Array(TETRIS_COLS).fill(null));
}

export function createBag(): TetrominoType[] {
  const types: TetrominoType[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
  for (let i = types.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [types[i], types[j]] = [types[j], types[i]];
  }
  return types;
}

export function spawnPiece(type: TetrominoType): ActivePiece {
  const matrix = SHAPES[type].map((row) => [...row]);
  const col = Math.floor((TETRIS_COLS - matrix[0].length) / 2);
  return {
    type,
    matrix,
    row: 0,
    col,
  };
}

export function rotateMatrixCW(matrix: number[][]): number[][] {
  const size = matrix.length;
  return Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (__, c) => matrix[size - 1 - c][r])
  );
}

export function isValidPosition(
  board: (TetrominoType | null)[][],
  matrix: number[][],
  row: number,
  col: number
): boolean {
  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix[r].length; c++) {
      if (!matrix[r][c]) continue;
      const br = row + r;
      const bc = col + c;
      if (bc < 0 || bc >= TETRIS_COLS || br >= TETRIS_ROWS) {
        return false;
      }
      if (br >= 0 && board[br][bc] !== null) {
        return false;
      }
    }
  }
  return true;
}

export function getGhostRow(
  board: (TetrominoType | null)[][],
  piece: ActivePiece
): number {
  let row = piece.row;
  while (isValidPosition(board, piece.matrix, row + 1, piece.col)) {
    row++;
  }
  return row;
}

export function mergePieceToBoard(
  board: (TetrominoType | null)[][],
  piece: ActivePiece
): (TetrominoType | null)[][] {
  const next = board.map((r) => [...r]);
  for (let r = 0; r < piece.matrix.length; r++) {
    for (let c = 0; c < piece.matrix[r].length; c++) {
      if (!piece.matrix[r][c]) continue;
      const br = piece.row + r;
      const bc = piece.col + c;
      if (br >= 0 && br < TETRIS_ROWS && bc >= 0 && bc < TETRIS_COLS) {
        next[br][bc] = piece.type;
      }
    }
  }
  return next;
}

export function clearCompletedLines(board: (TetrominoType | null)[][]): {
  board: (TetrominoType | null)[][];
  linesCleared: number;
} {
  const remaining = board.filter((row) => row.some((cell) => cell === null));
  const linesCleared = TETRIS_ROWS - remaining.length;
  const freshRows = Array.from({ length: linesCleared }, () =>
    Array<TetrominoType | null>(TETRIS_COLS).fill(null)
  );
  return {
    board: [...freshRows, ...remaining],
    linesCleared,
  };
}
