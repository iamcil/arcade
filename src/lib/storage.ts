import type { ArcadeHighScores, GameId, ThemeMode } from '../types/game';

const KEYS = {
  theme: 'minesweeper_theme',
  volume: 'arcade_sfx_volume',
  hideStats: 'arcade_hide_stats',
  activeGame: 'arcade_active_game',
  highScores: 'arcade_high_scores',
} as const;

const DEFAULT_SCORES: ArcadeHighScores = {
  game2048: 0,
  angle: 0,
  breakout: 0,
  tetris: 0,
  snake: 0,
  trex: 0,
  sequenceMemory: 0,
  reflexBestMs: 0,
  minesweeperBestMs: {},
};

export function getStoredTheme(): ThemeMode {
  try {
    const val = localStorage.getItem(KEYS.theme);
    if (val === 'light' || val === 'dark' || val === 'system') return val;
  } catch {
    // Ignore
  }
  return 'system';
}

export function setStoredTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(KEYS.theme, theme);
  } catch {
    // Ignore
  }
}

export function applyThemeClass(theme: ThemeMode): void {
  const root = document.documentElement;
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
  root.classList.toggle('dark', isDark);
}

export function getStoredVolume(): number {
  try {
    const val = localStorage.getItem(KEYS.volume);
    if (val !== null) {
      const parsed = Number.parseFloat(val);
      if (Number.isFinite(parsed)) {
        return Math.min(1, Math.max(0, parsed));
      }
    }
  } catch {
    // Ignore
  }
  return 0.6;
}

export function setStoredVolume(volume: number): void {
  try {
    localStorage.setItem(KEYS.volume, String(Math.min(1, Math.max(0, volume))));
  } catch {
    // Ignore
  }
}

export function getStoredHideStats(): boolean {
  try {
    return localStorage.getItem(KEYS.hideStats) === 'true';
  } catch {
    return false;
  }
}

export function setStoredHideStats(hide: boolean): void {
  try {
    localStorage.setItem(KEYS.hideStats, String(hide));
  } catch {
    // Ignore
  }
}

const VALID_GAME_IDS = new Set<string>([
  '2048',
  'angle',
  'breakout',
  'connect-four',
  'fifteen',
  'freecell',
  'gomoku',
  'hashi',
  'hitori',
  'lits',
  'loopy',
  'minesweeper',
  'nonograms',
  'numberlink',
  'nurikabe',
  'pairs',
  'pearl',
  'pipes',
  'queens',
  'reflex',
  'sequence-memory',
  'shikaku',
  'snake',
  'solitaire',
  'sudoku',
  'tango',
  'tetris',
  'tic-tac-toe',
  'trex',
]);

export function getStoredActiveGame(): GameId {
  try {
    const val = localStorage.getItem(KEYS.activeGame);
    if (val && VALID_GAME_IDS.has(val)) {
      return val as GameId;
    }
  } catch {
    // Ignore
  }
  return 'minesweeper';
}

export function setStoredActiveGame(id: GameId): void {
  try {
    localStorage.setItem(KEYS.activeGame, id);
  } catch {
    // Ignore
  }
}

export function getStoredHighScores(): ArcadeHighScores {
  try {
    const raw = localStorage.getItem(KEYS.highScores);
    if (!raw) return DEFAULT_SCORES;
    const parsed = JSON.parse(raw) as Partial<ArcadeHighScores>;
    return {
      ...DEFAULT_SCORES,
      ...parsed,
      minesweeperBestMs: {
        ...DEFAULT_SCORES.minesweeperBestMs,
        ...(parsed.minesweeperBestMs ?? {}),
      },
    };
  } catch {
    return DEFAULT_SCORES;
  }
}

export function setStoredHighScores(scores: ArcadeHighScores): void {
  try {
    localStorage.setItem(KEYS.highScores, JSON.stringify(scores));
  } catch {
    // Ignore
  }
}
