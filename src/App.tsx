import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  HelpCircle,
  Maximize2,
  Minimize2,
  Moon,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BreakoutGame } from './components/game/BreakoutGame';
import { ConnectFourGame } from './components/game/ConnectFourGame';
import { FifteenGame } from './components/game/FifteenGame';
import { FreeCellGame } from './components/game/FreeCellGame';
import { Game2048 } from './components/game/Game2048';
import { GomokuGame } from './components/game/GomokuGame';
import { HashiGame } from './components/game/HashiGame';
import { HitoriGame } from './components/game/HitoriGame';
import { LitsGame } from './components/game/LitsGame';
import { LoopyGame } from './components/game/LoopyGame';
import { MinesweeperGame } from './components/game/MinesweeperGame';
import { NonogramsGame } from './components/game/NonogramsGame';
import { NumberlinkGame } from './components/game/NumberlinkGame';
import { NurikabeGame } from './components/game/NurikabeGame';
import { PairsGame } from './components/game/PairsGame';
import { PearlGame } from './components/game/PearlGame';
import { PipesGame } from './components/game/PipesGame';
import { QueensGame } from './components/game/QueensGame';
import { ReflexGame } from './components/game/ReflexGame';
import { SequenceMemoryGame } from './components/game/SequenceMemoryGame';
import { ShikakuGame } from './components/game/ShikakuGame';
import { SnakeGame } from './components/game/SnakeGame';
import { SolitaireGame } from './components/game/SolitaireGame';
import { SudokuGame } from './components/game/SudokuGame';
import { TangoGame } from './components/game/TangoGame';
import { TetrisGame } from './components/game/TetrisGame';
import { TicTacToeGame } from './components/game/TicTacToeGame';
import { TRexGame } from './components/game/TRexGame';
import { IconButton } from './components/ui/IconButton';
import { Modal } from './components/ui/Modal';
import { SelectDropdown } from './components/ui/SelectDropdown';
import { ARCADE_GAMES } from './lib/constants';
import { setSfxVolume } from './lib/sound';
import {
  applyThemeClass,
  getStoredActiveGame,
  getStoredHideStats,
  getStoredHighScores,
  getStoredTheme,
  getStoredVolume,
  setStoredActiveGame,
  setStoredHideStats,
  setStoredHighScores,
  setStoredTheme,
  setStoredVolume,
} from './lib/storage';
import type { ArcadeHighScores, DifficultyId, GameId, ThemeMode } from './types/game';

export function App() {
  const [activeGame, setActiveGame] = useState<GameId>(() => getStoredActiveGame());
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());
  const [volume, setVolume] = useState<number>(() => {
    const initial = getStoredVolume();
    setSfxVolume(initial);
    return initial;
  });
  const [hideStats, setHideStats] = useState<boolean>(() => getStoredHideStats());
  const [fullscreen, setFullscreen] = useState(false);
  const [highScores, setHighScores] = useState<ArcadeHighScores>(() =>
    getStoredHighScores()
  );
  const [helpOpen, setHelpOpen] = useState(false);
  const [downloadingOffline, setDownloadingOffline] = useState(false);

  const lastNonZeroVolumeRef = useRef<number>(volume > 0 ? volume : 0.7);

  useEffect(() => {
    applyThemeClass(theme);
    setStoredTheme(theme);

    if (theme !== 'system' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => applyThemeClass('system');
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, [theme]);

  useEffect(() => {
    setStoredActiveGame(activeGame);
  }, [activeGame]);

  useEffect(() => {
    setSfxVolume(volume);
    setStoredVolume(volume);
    if (volume > 0) {
      lastNonZeroVolumeRef.current = volume;
    }
  }, [volume]);

  useEffect(() => {
    setStoredHideStats(hideStats);
  }, [hideStats]);

  useEffect(() => {
    setStoredHighScores(highScores);
  }, [highScores]);

  const handleToggleFullscreen = async () => {
    const next = !fullscreen;
    setFullscreen(next);
    try {
      if (next && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else if (!next && document.fullscreenElement) {
        await document.exitFullscreen();
      }
    } catch {
      // Safe fallback inside sandboxed iframes
    }
  };

  const handleToggleTheme = () => {
    const currentlyDark = document.documentElement.classList.contains('dark');
    setTheme(currentlyDark ? 'light' : 'dark');
  };

  const handleToggleMute = () => {
    if (volume > 0) {
      setVolume(0);
    } else {
      setVolume(lastNonZeroVolumeRef.current || 0.7);
    }
  };

  const handleDownloadOffline = async () => {
    if (downloadingOffline) return;
    setDownloadingOffline(true);
    try {
      let htmlContent: string | null = null;
      const isStandalone = Boolean(
        document.querySelector('meta[name="arcade-standalone"]')
      );

      if (!isStandalone) {
        try {
          const response = await fetch('./arcade.html', { cache: 'no-store' });
          if (response.ok) {
            const text = await response.text();
            if (text.includes('id="root"')) {
              htmlContent = text;
            }
          }
        } catch {
          // Fall back to standalone serialization if offline
        }
      }

      if (!htmlContent && isStandalone) {
        const clone = document.documentElement.cloneNode(true) as HTMLElement;
        clone.classList.remove('dark');
        const rootEl = clone.querySelector('#root');
        if (rootEl) rootEl.innerHTML = '';
        htmlContent = `<!doctype html>\n${clone.outerHTML}`;
      }

      if (!htmlContent) return;

      const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'arcade.html';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setDownloadingOffline(false);
    }
  };

  const handleMinesweeperWin = useCallback(
    (difficulty: DifficultyId, elapsedMs: number) => {
      if (difficulty === 'custom') return;
      setHighScores((prev) => {
        const currentBest = prev.minesweeperBestMs[difficulty];
        if (currentBest !== undefined && currentBest <= elapsedMs) return prev;
        return {
          ...prev,
          minesweeperBestMs: {
            ...prev.minesweeperBestMs,
            [difficulty]: elapsedMs,
          },
        };
      });
    },
    []
  );

  const updateBestScore = useCallback(
    (
      key: 'game2048' | 'tetris' | 'snake' | 'trex' | 'sequenceMemory' | 'breakout',
      score: number
    ) => {
      setHighScores((prev) => {
        if (score <= prev[key]) return prev;
        return { ...prev, [key]: score };
      });
    },
    []
  );

  const updateBestReflexMs = useCallback((ms: number) => {
    setHighScores((prev) => {
      if (prev.reflexBestMs > 0 && prev.reflexBestMs <= ms) return prev;
      return { ...prev, reflexBestMs: ms };
    });
  }, []);

  const isDarkActive =
    theme === 'dark' ||
    (theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const currentMeta =
    ARCADE_GAMES.find((g) => g.id === activeGame) ?? ARCADE_GAMES[0];

  return (
    <div className="min-h-[100dvh] w-full bg-canvas text-ink-primary flex items-center justify-center p-3 sm:p-8 lg:p-12 relative">
      {fullscreen && (
        <div className="fixed top-4 right-4 z-30">
          <IconButton
            variant="surface"
            size="md"
            label="Exit fullscreen"
            onClick={handleToggleFullscreen}
          >
            <Minimize2 className="h-4 w-4" strokeWidth={1.75} />
          </IconButton>
        </div>
      )}

      <div className="w-full max-w-4xl mx-auto flex flex-col gap-4 sm:gap-7">
        {!fullscreen && (
          <header className="flex items-center justify-between gap-2 sm:gap-3 min-w-0">
            <SelectDropdown
              value={activeGame}
              options={[
                { value: 'random' as GameId, label: 'Random Game' },
                ...ARCADE_GAMES.map((g) => ({
                  value: g.id,
                  label: g.label,
                  group: g.category,
                })),
              ]}
              onChange={(nextValue) => {
                if ((nextValue as string) === 'random') {
                  const pool = ARCADE_GAMES.filter((g) => g.id !== activeGame);
                  const pick =
                    pool[Math.floor(Math.random() * pool.length)] ?? ARCADE_GAMES[0];
                  setActiveGame(pick.id);
                } else {
                  setActiveGame(nextValue);
                }
              }}
              ariaLabel="Select game"
              align="left"
              className="min-w-0 flex-1 max-w-44 sm:max-w-56"
              menuClassName="w-60"
            />

            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
              {/* Hover-expanding volume control on desktop, tap-mute on mobile */}
              <div className="group flex items-center h-8 px-2 rounded-lg border border-line bg-surface hover:bg-hover transition-colors duration-150">
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={volume === 0 ? 'Unmute sound effects' : 'Mute sound effects'}
                  title={volume === 0 ? 'Unmute' : `Volume: ${Math.round(volume * 100)}%`}
                  className="text-ink-secondary group-hover:text-ink-strong cursor-pointer inline-flex items-center justify-center shrink-0"
                >
                  {volume === 0 ? (
                    <VolumeX className="h-4 w-4" strokeWidth={1.75} />
                  ) : (
                    <Volume2 className="h-4 w-4" strokeWidth={1.75} />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(volume * 100)}
                  onChange={(e) => setVolume(Number(e.target.value) / 100)}
                  aria-label="Sound effects volume"
                  className="hidden sm:block arcade-slider w-0 opacity-0 ml-0 pointer-events-none group-hover:w-20 group-hover:opacity-100 group-hover:ml-2 group-hover:pointer-events-auto group-focus-within:w-20 group-focus-within:opacity-100 group-focus-within:ml-2 group-focus-within:pointer-events-auto transition-all duration-200"
                />
              </div>

              <IconButton
                variant={hideStats ? 'solid' : 'outline'}
                size="md"
                label={hideStats ? 'Show stats' : 'Hide stats'}
                onClick={() => setHideStats((prev) => !prev)}
              >
                {hideStats ? (
                  <EyeOff className="h-4 w-4" strokeWidth={1.75} />
                ) : (
                  <Eye className="h-4 w-4" strokeWidth={1.75} />
                )}
              </IconButton>

              <IconButton
                variant="outline"
                size="md"
                label="Fullscreen mode"
                onClick={handleToggleFullscreen}
              >
                <Maximize2 className="h-4 w-4" strokeWidth={1.75} />
              </IconButton>

              <IconButton
                variant="outline"
                size="md"
                label="Download offline arcade.html"
                disabled={downloadingOffline}
                onClick={handleDownloadOffline}
              >
                <Download
                  className={`h-4 w-4 ${downloadingOffline ? 'animate-pulse' : ''}`}
                  strokeWidth={1.75}
                />
              </IconButton>

              <IconButton
                variant="outline"
                size="md"
                label="Controls"
                onClick={() => setHelpOpen(true)}
              >
                <HelpCircle className="h-4 w-4" strokeWidth={1.75} />
              </IconButton>

              <IconButton
                variant="outline"
                size="md"
                label={isDarkActive ? 'Light mode' : 'Dark mode'}
                onClick={handleToggleTheme}
              >
                {isDarkActive ? (
                  <Sun className="h-4 w-4" strokeWidth={1.75} />
                ) : (
                  <Moon className="h-4 w-4" strokeWidth={1.75} />
                )}
              </IconButton>
            </div>
          </header>
        )}

        {/* Fixed-height desktop stage so navbar stays rock-steady when switching games */}
        <main className="w-full sm:h-[580px] overflow-y-auto no-scrollbar flex flex-col items-center">
          <div className="w-full my-auto flex justify-center py-1">
            {activeGame === '2048' && (
              <Game2048
                hideStats={hideStats}
                fullscreen={fullscreen}
                bestScore={highScores.game2048}
                onBestScoreChange={(score) => updateBestScore('game2048', score)}
              />
            )}
            {activeGame === 'breakout' && (
              <BreakoutGame
                hideStats={hideStats}
                fullscreen={fullscreen}
                bestScore={highScores.breakout}
                onBestScoreChange={(score) => updateBestScore('breakout', score)}
              />
            )}
            {activeGame === 'connect-four' && (
              <ConnectFourGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'fifteen' && (
              <FifteenGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'freecell' && (
              <FreeCellGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'gomoku' && (
              <GomokuGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'hashi' && (
              <HashiGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'hitori' && (
              <HitoriGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'lits' && (
              <LitsGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'loopy' && (
              <LoopyGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'minesweeper' && (
              <MinesweeperGame
                hideStats={hideStats}
                fullscreen={fullscreen}
                bestMsByDifficulty={highScores.minesweeperBestMs}
                onWin={handleMinesweeperWin}
              />
            )}
            {activeGame === 'nonograms' && (
              <NonogramsGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'numberlink' && (
              <NumberlinkGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'nurikabe' && (
              <NurikabeGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'pairs' && (
              <PairsGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'pearl' && (
              <PearlGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'pipes' && (
              <PipesGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'queens' && (
              <QueensGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'reflex' && (
              <ReflexGame
                hideStats={hideStats}
                fullscreen={fullscreen}
                bestMs={highScores.reflexBestMs}
                onBestMsChange={updateBestReflexMs}
              />
            )}
            {activeGame === 'sequence-memory' && (
              <SequenceMemoryGame
                hideStats={hideStats}
                fullscreen={fullscreen}
                bestScore={highScores.sequenceMemory}
                onBestScoreChange={(score) => updateBestScore('sequenceMemory', score)}
              />
            )}
            {activeGame === 'shikaku' && (
              <ShikakuGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'snake' && (
              <SnakeGame
                hideStats={hideStats}
                fullscreen={fullscreen}
                bestScore={highScores.snake}
                onBestScoreChange={(score) => updateBestScore('snake', score)}
              />
            )}
            {activeGame === 'solitaire' && (
              <SolitaireGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'sudoku' && (
              <SudokuGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'tango' && (
              <TangoGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'tetris' && (
              <TetrisGame
                hideStats={hideStats}
                fullscreen={fullscreen}
                bestScore={highScores.tetris}
                onBestScoreChange={(score) => updateBestScore('tetris', score)}
              />
            )}
            {activeGame === 'tic-tac-toe' && (
              <TicTacToeGame hideStats={hideStats} fullscreen={fullscreen} />
            )}
            {activeGame === 'trex' && (
              <TRexGame
                hideStats={hideStats}
                fullscreen={fullscreen}
                bestScore={highScores.trex}
                onBestScoreChange={(score) => updateBestScore('trex', score)}
              />
            )}
          </div>
        </main>
      </div>

      <Modal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        title={currentMeta.label}
      >
        <p className="text-sm text-ink-secondary leading-relaxed">
          {currentMeta.summary}
        </p>
      </Modal>
    </div>
  );
}

export default App;
