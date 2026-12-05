export type SudokuDifficulty = 'easy' | 'medium' | 'hard';

export type SudokuGrid = number[][];

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function isValidPlacement(grid: SudokuGrid, row: number, col: number, num: number): boolean {
  for (let i = 0; i < 9; i++) {
    if (grid[row][i] === num || grid[i][col] === num) return false;
  }
  const boxRow = Math.floor(row / 3) * 3;
  const boxCol = Math.floor(col / 3) * 3;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      if (grid[boxRow + r][boxCol + c] === num) return false;
    }
  }
  return true;
}

function fillGrid(grid: SudokuGrid): boolean {
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (grid[r][c] !== 0) continue;
      const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
      for (const num of digits) {
        if (isValidPlacement(grid, r, c, num)) {
          grid[r][c] = num;
          if (fillGrid(grid)) return true;
          grid[r][c] = 0;
        }
      }
      return false;
    }
  }
  return true;
}

function countSolutions(grid: SudokuGrid, limit = 2): number {
  let bestRow = -1;
  let bestCol = -1;
  let bestCandidates: number[] | null = null;

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (grid[r][c] !== 0) continue;
      const candidates: number[] = [];
      for (let num = 1; num <= 9; num++) {
        if (isValidPlacement(grid, r, c, num)) candidates.push(num);
      }
      if (candidates.length === 0) return 0;
      if (bestCandidates === null || candidates.length < bestCandidates.length) {
        bestRow = r;
        bestCol = c;
        bestCandidates = candidates;
        if (candidates.length === 1) break;
      }
    }
    if (bestCandidates && bestCandidates.length === 1) break;
  }

  if (bestCandidates === null || bestRow === -1 || bestCol === -1) {
    return 1;
  }

  let total = 0;
  for (const num of bestCandidates) {
    grid[bestRow][bestCol] = num;
    total += countSolutions(grid, limit - total);
    grid[bestRow][bestCol] = 0;
    if (total >= limit) return total;
  }
  return total;
}

export interface GeneratedSudoku {
  puzzle: SudokuGrid;
  solution: SudokuGrid;
}

export function generateSudoku(difficulty: SudokuDifficulty): GeneratedSudoku {
  const solution: SudokuGrid = Array.from({ length: 9 }, () => Array(9).fill(0));
  fillGrid(solution);

  const puzzle: SudokuGrid = solution.map((row) => [...row]);
  const removalsTarget = difficulty === 'easy' ? 36 : difficulty === 'medium' ? 46 : 54;

  const coords = shuffle(
    Array.from({ length: 81 }, (_, idx) => [Math.floor(idx / 9), idx % 9] as [number, number])
  );

  let removed = 0;
  for (const [r, c] of coords) {
    if (removed >= removalsTarget) break;
    const backup = puzzle[r][c];
    puzzle[r][c] = 0;

    const testCopy = puzzle.map((row) => [...row]);
    if (countSolutions(testCopy, 2) !== 1) {
      puzzle[r][c] = backup;
    } else {
      removed++;
    }
  }

  return { puzzle, solution };
}

export function getSudokuConflicts(grid: SudokuGrid): boolean[][] {
  const conflicts: boolean[][] = Array.from({ length: 9 }, () => Array(9).fill(false));

  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      const val = grid[r][c];
      if (val === 0) continue;

      for (let i = 0; i < 9; i++) {
        if (i !== c && grid[r][i] === val) {
          conflicts[r][c] = true;
          conflicts[r][i] = true;
        }
        if (i !== r && grid[i][c] === val) {
          conflicts[r][c] = true;
          conflicts[i][c] = true;
        }
      }

      const br = Math.floor(r / 3) * 3;
      const bc = Math.floor(c / 3) * 3;
      for (let dr = 0; dr < 3; dr++) {
        for (let dc = 0; dc < 3; dc++) {
          const rr = br + dr;
          const cc = bc + dc;
          if ((rr !== r || cc !== c) && grid[rr][cc] === val) {
            conflicts[r][c] = true;
            conflicts[rr][cc] = true;
          }
        }
      }
    }
  }

  return conflicts;
}

export function isSudokuComplete(grid: SudokuGrid): boolean {
  const conflicts = getSudokuConflicts(grid);
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (grid[r][c] === 0 || conflicts[r][c]) return false;
    }
  }
  return true;
}
