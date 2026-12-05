export type ThemeMode = 'light' | 'dark' | 'system';

export type GameCategory = 'Arcade' | 'Board' | 'Cards' | 'Puzzles';

export type GameId =
  | '2048'
  | 'breakout'
  | 'connect-four'
  | 'fifteen'
  | 'freecell'
  | 'gomoku'
  | 'hashi'
  | 'hitori'
  | 'lits'
  | 'loopy'
  | 'minesweeper'
  | 'nonograms'
  | 'nurikabe'
  | 'pairs'
  | 'pearl'
  | 'pipes'
  | 'reflex'
  | 'sequence-memory'
  | 'shikaku'
  | 'snake'
  | 'solitaire'
  | 'sudoku'
  | 'tetris'
  | 'tic-tac-toe'
  | 'trex';

export type DifficultyId = 'beginner' | 'intermediate' | 'custom';

export interface BoardConfig {
  id: DifficultyId;
  label: string;
  rows: number;
  cols: number;
  mines: number;
}

export type GameStatus = 'idle' | 'playing' | 'won' | 'lost';

export interface CellState {
  row: number;
  col: number;
  isMine: boolean;
  isRevealed: boolean;
  isFlagged: boolean;
  isQuestion: boolean;
  isExploded: boolean;
  isWrongFlag: boolean;
  adjacentMines: number;
}

export interface ArcadeHighScores {
  game2048: number;
  breakout: number;
  tetris: number;
  snake: number;
  trex: number;
  sequenceMemory: number;
  reflexBestMs: number;
  minesweeperBestMs: Partial<Record<Exclude<DifficultyId, 'custom'>, number>>;
}
