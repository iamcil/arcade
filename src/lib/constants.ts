import type { BoardConfig, DifficultyId, GameCategory, GameId } from '../types/game';

export const DIFFICULTY_PRESETS: Record<Exclude<DifficultyId, 'custom'>, BoardConfig> = {
  beginner: {
    id: 'beginner',
    label: '9×9',
    rows: 9,
    cols: 9,
    mines: 10,
  },
  intermediate: {
    id: 'intermediate',
    label: '16×16',
    rows: 16,
    cols: 16,
    mines: 40,
  },
};

export const DEFAULT_CUSTOM_CONFIG: BoardConfig = {
  id: 'custom',
  label: 'Custom',
  rows: 12,
  cols: 20,
  mines: 35,
};

const CATEGORY_ORDER: Record<GameCategory, number> = {
  Arcade: 0,
  Board: 1,
  Cards: 2,
  Puzzles: 3,
};

const RAW_ARCADE_GAMES: Array<{
  id: GameId;
  label: string;
  category: GameCategory;
  summary: string;
}> = [
  {
    id: '2048',
    label: '2048',
    category: 'Arcade',
    summary: 'Slide tiles with Arrow keys, WASD, or swipe to merge matching numbers. Press Esc to pause.',
  },
  {
    id: 'angle',
    label: 'Angle',
    category: 'Arcade',
    summary: 'Drag the angle dial (or enter degrees) to estimate the target angle within 5°. Use higher/lower and proximity feedback to hit the target and extend your streak.',
  },
  {
    id: 'breakout',
    label: 'Breakout',
    category: 'Arcade',
    summary: 'Move the paddle with Arrow keys, A/D, mouse, or touch to bounce the ball and clear every brick. Space launches or pauses.',
  },
  {
    id: 'connect-four',
    label: 'Connect Four',
    category: 'Board',
    summary: 'Drop discs into the 7×6 grid to connect four horizontally, vertically, or diagonally against Easy, Medium, or Hard AI, or locally in 2 Players mode.',
  },
  {
    id: 'fifteen',
    label: 'Fifteen',
    category: 'Puzzles',
    summary: 'Sliding number puzzle in 3×3, 4×4, or 5×5. Click tiles or use Arrow keys / swipe to arrange numbers in order. Press Esc to pause.',
  },
  {
    id: 'freecell',
    label: 'Solitaire (Free Cell)',
    category: 'Cards',
    summary: 'Move all 52 cards to the four foundations using the four temporary free cells and alternating-color tableau stacks.',
  },
  {
    id: 'gomoku',
    label: 'Gomoku (Bovo)',
    category: 'Board',
    summary: 'Five-in-a-row on a 15×15 board. Place stones on intersections to form an unbroken line of five against Easy, Medium, or Hard AI, or locally in 2 Players mode.',
  },
  {
    id: 'hashi',
    label: 'Bridges (Hashi)',
    category: 'Puzzles',
    summary: 'Connect every island with horizontal or vertical bridges (1 or 2) matching each island number, with no crossing bridges and all islands connected. Click between islands or click two islands to cycle bridges.',
  },
  {
    id: 'hitori',
    label: 'Singles (Hitori)',
    category: 'Puzzles',
    summary: 'Shade cells so no number repeats in any row or column. Shaded cells cannot touch orthogonally, and all unshaded cells must remain connected. Left-click to shade, right-click to mark safe.',
  },
  {
    id: 'lits',
    label: 'LITS',
    category: 'Puzzles',
    summary: 'Shade one tetromino (L, I, T, or S) in every region. Adjacent regions cannot share the same tetromino shape, no 2×2 shaded blocks are allowed, and all shaded cells must connect. Drag to shade, right-click to mark ×.',
  },
  {
    id: 'loopy',
    label: 'Loopy (Slitherlink)',
    category: 'Puzzles',
    summary: 'Draw a single continuous closed loop along grid edges so each numbered cell has that exact number of loop edges around it. Left-click edges to draw, right-click or use × mode to exclude edges.',
  },
  {
    id: 'minesweeper',
    label: 'Minesweeper',
    category: 'Puzzles',
    summary: 'Left-click to reveal or chord satisfied numbers. Right-click (or long-press on mobile) to flag mines. Press Esc to pause.',
  },
  {
    id: 'nonograms',
    label: 'Nonograms',
    category: 'Puzzles',
    summary: 'Fill cells to match the row and column run-length clues. Left-click or drag to fill, right-click or toggle × mode to mark empty squares. Press Esc to pause.',
  },
  {
    id: 'numberlink',
    label: 'Numberlink',
    category: 'Puzzles',
    summary: 'Connect matching number pairs with continuous non-crossing paths so every cell in the grid is filled. Drag from a number or path end; right-click to clear a path.',
  },
  {
    id: 'nurikabe',
    label: 'Nurikabe',
    category: 'Puzzles',
    summary: 'Shade the sea (black) around white islands so each island has one clue matching its area, all sea cells connect, and no 2×2 sea pools exist. Drag to shade sea, right-click or toggle dot mode to mark islands.',
  },
  {
    id: 'pairs',
    label: 'Pairs',
    category: 'Arcade',
    summary: 'Flip two cards at a time to match all duplicate symbol pairs in as few moves and as little time as possible. Press Esc to pause.',
  },
  {
    id: 'pearl',
    label: 'Pearl (Masyu)',
    category: 'Puzzles',
    summary: 'Draw a single closed loop passing through every pearl. White pearls go straight and turn immediately before or after; black pearls turn on the pearl and go straight on both sides.',
  },
  {
    id: 'pipes',
    label: 'Pipes',
    category: 'Puzzles',
    summary: 'Rotate tiles to connect every pipe in the network to the center hub without dangling ends or loops. Left-click rotates clockwise, right-click rotates counter-clockwise.',
  },
  {
    id: 'queens',
    label: 'Queens',
    category: 'Puzzles',
    summary: 'Place one Queen in every row, column, and outlined region so no two Queens touch, even diagonally. Click to cycle × and Queen (or switch to Queen mode); drag to mark ×.',
  },
  {
    id: 'reflex',
    label: 'Reflex',
    category: 'Arcade',
    summary: 'Click or press Space to arm, wait for the pad to light up, then react as quickly as possible.',
  },
  {
    id: 'sequence-memory',
    label: 'Sequence Memory',
    category: 'Arcade',
    summary: 'Watch the illuminated tile sequence and repeat it in the exact order. Each round adds one more step.',
  },
  {
    id: 'shikaku',
    label: 'Rectangles (Shikaku)',
    category: 'Puzzles',
    summary: 'Divide the entire grid into non-overlapping rectangles. Each rectangle must contain exactly one number equal to its area. Drag across cells to draw a rectangle; click a rectangle to remove it.',
  },
  {
    id: 'snake',
    label: 'Snake',
    category: 'Arcade',
    summary: 'Steer with Arrow keys, WASD, or swipe to collect targets without hitting walls or yourself. Esc to pause.',
  },
  {
    id: 'solitaire',
    label: 'Solitaire (Klondike)',
    category: 'Cards',
    summary: 'Classic Klondike Solitaire. Click a card to select it, then click a destination pile to move it. Press Esc to pause.',
  },
  {
    id: 'sudoku',
    label: 'Sudoku',
    category: 'Puzzles',
    summary: 'Fill every row, column, and 3×3 box with 1–9. Press N for pencil notes, Esc to pause.',
  },
  {
    id: 'tango',
    label: 'Tango (Binairo+)',
    category: 'Puzzles',
    summary: 'Fill every row and column with equal Suns and Moons, no more than two identical symbols adjacent, and satisfy all = (same) and × (opposite) clues. Left-click to cycle, right-click to reverse.',
  },
  {
    id: 'tetris',
    label: 'Tetris',
    category: 'Arcade',
    summary: 'Arrows/WASD to move and rotate, Space to hard drop, C/Shift to hold, Esc to pause.',
  },
  {
    id: 'tic-tac-toe',
    label: 'Tic-Tac-Toe',
    category: 'Board',
    summary: 'Play locally in 2 Players mode or against Easy, Medium, Hard, or Unbeatable AI as X or O. Get three in a row horizontally, vertically, or diagonally.',
  },
  {
    id: 'trex',
    label: 'T-Rex',
    category: 'Arcade',
    summary: 'Space, Up Arrow, or tap to jump; Down Arrow to duck. Avoid cacti and pterodactyls. Esc to pause.',
  },
];

export const ARCADE_GAMES = [...RAW_ARCADE_GAMES].sort((a, b) => {
  const catDiff = CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category];
  if (catDiff !== 0) return catDiff;
  return a.label.localeCompare(b.label, 'en', { numeric: true, sensitivity: 'base' });
});
