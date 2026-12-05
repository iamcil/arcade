import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import {
  createInitial2048Grid,
  hasMoves2048,
  move2048,
  type Direction2048,
  type Grid2048,
} from '../../lib/game2048';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playFlagSound, playRevealSound, playWinSound } from '../../lib/sound';
import { AlertBanner } from '../ui/AlertBanner';
import { IconButton } from '../ui/IconButton';
import { GameEndModal } from './GameEndModal';

interface Game2048Props {
  hideStats: boolean;
  fullscreen: boolean;
  bestScore: number;
  onBestScoreChange: (score: number) => void;
}

interface Session2048 {
  grid: Grid2048;
  score: number;
  hasWon: boolean;
  keepPlaying: boolean;
  gameOver: boolean;
  paused: boolean;
}

function getTileStyle(value: number): string {
  if (value === 0) return 'bg-subtle border border-line-subtle text-transparent';
  if (value === 2) return 'bg-canvas border border-line text-ink-secondary font-semibold';
  if (value === 4) return 'bg-subtle border border-line-strong text-ink-strong font-semibold';
  if (value === 8) return 'bg-muted border border-line-strong text-ink-strong font-bold';
  if (value === 16) return 'bg-hover-strong border border-line-strong text-ink-strong font-bold';
  if (value === 32 || value === 64) {
    return 'bg-ink-secondary border border-ink-secondary text-canvas font-bold';
  }
  return 'bg-accent border border-transparent text-accent-fg font-extrabold';
}

function getTileTextSize(value: number): string {
  if (value >= 1024) return 'text-lg sm:text-xl';
  if (value >= 128) return 'text-xl sm:text-2xl';
  return 'text-2xl sm:text-3xl';
}

export function Game2048({
  hideStats,
  fullscreen,
  bestScore,
  onBestScoreChange,
}: Game2048Props) {
  const saved = useRef(loadGameSession<Session2048>('2048')).current;

  const [grid, setGrid] = useState<Grid2048>(() =>
    saved?.grid?.length === 4 ? saved.grid : createInitial2048Grid()
  );
  const [score, setScore] = useState<number>(saved?.score ?? 0);
  const [paused, setPaused] = useState<boolean>(saved?.paused ?? false);
  const [hasWon, setHasWon] = useState<boolean>(saved?.hasWon ?? false);
  const [keepPlaying, setKeepPlaying] = useState<boolean>(saved?.keepPlaying ?? false);
  const [gameOver, setGameOver] = useState<boolean>(saved?.gameOver ?? false);
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.gameOver ?? false);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    saveGameSession<Session2048>('2048', {
      grid,
      score,
      hasWon,
      keepPlaying,
      gameOver,
      paused,
    });
  }, [grid, score, hasWon, keepPlaying, gameOver, paused]);

  const resetGame = useCallback(() => {
    setGrid(createInitial2048Grid());
    setScore(0);
    setPaused(false);
    setHasWon(false);
    setKeepPlaying(false);
    setGameOver(false);
    setEndModalOpen(false);
  }, []);

  const handleMove = useCallback(
    (direction: Direction2048) => {
      if (paused || gameOver) return;
      if (hasWon && !keepPlaying) return;

      const outcome = move2048(grid, direction);
      if (!outcome.moved) return;

      const nextScore = score + outcome.scoreGained;
      setGrid(outcome.grid);
      setScore(nextScore);

      if (nextScore > bestScore) {
        onBestScoreChange(nextScore);
      }

      if (outcome.reached2048 && !hasWon) {
        setHasWon(true);
        playWinSound();
      } else if (!hasMoves2048(outcome.grid)) {
        setGameOver(true);
        setEndModalOpen(true);
        playFlagSound(false);
      } else {
        playRevealSound(outcome.scoreGained > 0);
      }
    },
    [bestScore, gameOver, grid, hasWon, keepPlaying, onBestScoreChange, paused, score]
  );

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
        if (!gameOver) {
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
        if (gameOver) {
          event.preventDefault();
          resetGame();
          return;
        }
      }

      if (paused) return;

      const keyMap: Record<string, Direction2048> = {
        ArrowUp: 'up',
        w: 'up',
        W: 'up',
        ArrowDown: 'down',
        s: 'down',
        S: 'down',
        ArrowLeft: 'left',
        a: 'left',
        A: 'left',
        ArrowRight: 'right',
        d: 'right',
        D: 'right',
      };

      const dir = keyMap[event.key];
      if (dir) {
        event.preventDefault();
        handleMove(dir);
      } else if (event.key.toLowerCase() === 'r') {
        event.preventDefault();
        resetGame();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [endModalOpen, gameOver, handleMove, paused, resetGame]);

  return (
    <div className="w-full max-w-md mx-auto flex flex-col items-center gap-4">
      {!fullscreen && (
        <div className="w-full flex items-center justify-between gap-4">
          {!hideStats ? (
            <div className="flex items-center gap-4">
              <div className="font-mono tabular-nums text-lg font-semibold text-ink-strong">
                {score}
              </div>
              <div className="h-4 w-px bg-line-subtle" aria-hidden="true" />
              <div className="font-mono tabular-nums text-sm text-ink-subtle">
                {Math.max(score, bestScore)}
              </div>
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <IconButton
              variant="outline"
              size="md"
              label={paused ? 'Resume' : 'Pause'}
              onClick={() => setPaused((p) => !p)}
              disabled={gameOver}
            >
              {paused ? (
                <Play className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Pause className="h-4 w-4" strokeWidth={1.75} />
              )}
            </IconButton>
            <IconButton
              variant="solid"
              size="md"
              label="Reset"
              onClick={resetGame}
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
          </div>
        </div>
      )}

      {hasWon && !keepPlaying && (
        <div className="w-full">
          <AlertBanner
            mode="neutral"
            title="2048"
            action={
              <div className="flex items-center gap-2">
                <IconButton
                  variant="outline"
                  size="md"
                  label="Continue"
                  onClick={() => setKeepPlaying(true)}
                >
                  <Play className="h-3.5 w-3.5" strokeWidth={1.75} />
                </IconButton>
                <IconButton
                  variant="solid"
                  size="md"
                  label="Reset"
                  onClick={resetGame}
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                </IconButton>
              </div>
            }
          >
            <span className="font-mono tabular-nums">{score}</span>
          </AlertBanner>
        </div>
      )}

      <div
        className="relative w-full max-w-[360px] aspect-square bg-surface border border-line rounded-xl p-3 grid grid-cols-4 grid-rows-4 gap-2.5 touch-none select-none"
        onTouchStart={(e) => {
          const touch = e.touches[0];
          touchStartRef.current = { x: touch.clientX, y: touch.clientY };
        }}
        onTouchEnd={(e) => {
          if (!touchStartRef.current) return;
          const touch = e.changedTouches[0];
          const dx = touch.clientX - touchStartRef.current.x;
          const dy = touch.clientY - touchStartRef.current.y;
          touchStartRef.current = null;
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
          if (Math.abs(dx) > Math.abs(dy)) {
            handleMove(dx > 0 ? 'right' : 'left');
          } else {
            handleMove(dy > 0 ? 'down' : 'up');
          }
        }}
      >
        {grid.map((row, r) =>
          row.map((val, c) => (
            <div
              key={`${r}-${c}`}
              className={`rounded-lg font-mono tabular-nums flex items-center justify-center transition-colors duration-100 ${getTileStyle(
                val
              )} ${getTileTextSize(val)}`}
            >
              {val > 0 ? val : ''}
            </div>
          ))
        )}

        {paused && (
          <div className="absolute inset-0 bg-surface-glass backdrop-blur-xs rounded-xl flex items-center justify-center">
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
        open={endModalOpen && gameOver}
        outcome="lost"
        title="Game Over"
        metric={String(score)}
        onClose={() => setEndModalOpen(false)}
        onRestart={resetGame}
      />
    </div>
  );
}
