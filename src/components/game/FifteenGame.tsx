import { useCallback, useEffect, useRef, useState } from 'react';
import { Footprints, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playRevealSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { GameEndModal } from './GameEndModal';
import { formatTimeShort } from './MinesweeperGame';

interface FifteenGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

interface FifteenSession {
  board: number[];
  moves: number;
  elapsedMs: number;
  won: boolean;
  paused: boolean;
}

const SOLVED_BOARD = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 0];

function isSolved(board: number[]): boolean {
  for (let i = 0; i < 16; i++) {
    if (board[i] !== SOLVED_BOARD[i]) return false;
  }
  return true;
}

function createShuffledBoard(): number[] {
  const board = [...SOLVED_BOARD];
  let blank = 15;
  let lastBlank = -1;

  for (let step = 0; step < 180; step++) {
    const r = Math.floor(blank / 4);
    const c = blank % 4;
    const neighbors: number[] = [];
    if (r > 0) neighbors.push(blank - 4);
    if (r < 3) neighbors.push(blank + 4);
    if (c > 0) neighbors.push(blank - 1);
    if (c < 3) neighbors.push(blank + 1);

    const choices = neighbors.filter((n) => n !== lastBlank);
    const pick = choices[Math.floor(Math.random() * choices.length)];
    board[blank] = board[pick];
    board[pick] = 0;
    lastBlank = blank;
    blank = pick;
  }

  if (isSolved(board)) {
    [board[14], board[15]] = [board[15], board[14]];
    [board[13], board[14]] = [board[14], board[13]];
  }
  return board;
}

export function FifteenGame({ hideStats, fullscreen }: FifteenGameProps) {
  const saved = useRef(loadGameSession<FifteenSession>('fifteen')).current;

  const [board, setBoard] = useState<number[]>(() =>
    saved?.board?.length === 16 ? saved.board : createShuffledBoard()
  );
  const [moves, setMoves] = useState<number>(saved?.moves ?? 0);
  const [elapsedMs, setElapsedMs] = useState<number>(saved?.elapsedMs ?? 0);
  const [won, setWon] = useState<boolean>(saved?.won ?? false);
  const [paused, setPaused] = useState<boolean>(
    saved && !saved.won && saved.moves > 0 ? true : false
  );
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.won ?? false);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const latestRef = useRef<FifteenSession>({
    board,
    moves,
    elapsedMs,
    won,
    paused,
  });
  latestRef.current = { board, moves, elapsedMs, won, paused };

  useEffect(() => {
    saveGameSession('fifteen', latestRef.current);
  }, [board, moves, elapsedMs, won, paused]);

  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveGameSession('fifteen', {
        ...cur,
        paused: !cur.won && cur.moves > 0 ? true : cur.paused,
      });
    };
  }, []);

  useEffect(() => {
    if (won || paused || moves === 0) return;
    const interval = window.setInterval(() => {
      setElapsedMs((prev) => prev + 1000);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [won, paused, moves]);

  const startNewGame = useCallback(() => {
    setBoard(createShuffledBoard());
    setMoves(0);
    setElapsedMs(0);
    setWon(false);
    setPaused(false);
    setEndModalOpen(false);
  }, []);

  const applySlide = useCallback(
    (nextBoard: number[], stepCount = 1) => {
      setBoard(nextBoard);
      setMoves((m) => m + stepCount);
      if (isSolved(nextBoard)) {
        setWon(true);
        setEndModalOpen(true);
        playWinSound();
      } else {
        playRevealSound(false);
      }
    },
    []
  );

  const handleTileClick = useCallback(
    (index: number) => {
      if (won || paused) return;
      const blank = board.indexOf(0);
      if (blank === index) return;

      const r = Math.floor(index / 4);
      const c = index % 4;
      const br = Math.floor(blank / 4);
      const bc = blank % 4;

      if (r !== br && c !== bc) return;

      const next = [...board];
      let steps = 0;

      if (r === br) {
        const dir = c < bc ? -1 : 1;
        for (let col = bc; col !== c; col += dir) {
          const from = r * 4 + (col + dir);
          const to = r * 4 + col;
          next[to] = next[from];
          steps++;
        }
        next[index] = 0;
      } else {
        const dir = r < br ? -1 : 1;
        for (let row = br; row !== r; row += dir) {
          const from = (row + dir) * 4 + c;
          const to = row * 4 + c;
          next[to] = next[from];
          steps++;
        }
        next[index] = 0;
      }

      applySlide(next, steps);
    },
    [applySlide, board, paused, won]
  );

  const slideByDirection = useCallback(
    (dr: number, dc: number) => {
      if (won || paused) return;
      const blank = board.indexOf(0);
      const br = Math.floor(blank / 4);
      const bc = blank % 4;
      // Moving tiles in direction (dr, dc) means taking tile from (br - dr, bc - dc)
      const tr = br - dr;
      const tc = bc - dc;
      if (tr < 0 || tr >= 4 || tc < 0 || tc >= 4) return;
      const tileIdx = tr * 4 + tc;
      const next = [...board];
      next[blank] = next[tileIdx];
      next[tileIdx] = 0;
      applySlide(next, 1);
    },
    [applySlide, board, paused, won]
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
        if (!won && moves > 0) {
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
        if (won) {
          event.preventDefault();
          startNewGame();
          return;
        }
      }

      if (paused || won) return;

      const key = event.key.toLowerCase();
      if (key === 'arrowup' || key === 'w') {
        event.preventDefault();
        slideByDirection(-1, 0);
      } else if (key === 'arrowdown' || key === 's') {
        event.preventDefault();
        slideByDirection(1, 0);
      } else if (key === 'arrowleft' || key === 'a') {
        event.preventDefault();
        slideByDirection(0, -1);
      } else if (key === 'arrowright' || key === 'd') {
        event.preventDefault();
        slideByDirection(0, 1);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [endModalOpen, moves, paused, slideByDirection, startNewGame, won]);

  return (
    <div className="w-full max-w-[360px] flex flex-col items-center gap-4">
      {!fullscreen && (
        <div className="w-full flex items-center justify-between gap-3">
          {!hideStats ? (
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5 text-ink-strong">
                <Footprints className="h-4 w-4 text-ink-subtle" strokeWidth={1.75} />
                <span className="font-mono tabular-nums text-base font-semibold">
                  {moves}
                </span>
              </div>
              <div className="h-4 w-px bg-line-subtle" aria-hidden="true" />
              <div className="flex items-center gap-1.5 text-ink-strong">
                <Timer className="h-4 w-4 text-ink-subtle" strokeWidth={1.75} />
                <span className="font-mono tabular-nums text-base font-semibold">
                  {formatTimeShort(elapsedMs)}
                </span>
              </div>
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            {moves > 0 && !won && (
              <IconButton
                variant="outline"
                size="lg"
                label={paused ? 'Resume' : 'Pause'}
                onClick={() => setPaused((p) => !p)}
              >
                {paused ? (
                  <Play className="h-4 w-4" strokeWidth={1.75} />
                ) : (
                  <Pause className="h-4 w-4" strokeWidth={1.75} />
                )}
              </IconButton>
            )}
            <IconButton
              variant="solid"
              size="lg"
              label="Shuffle"
              onClick={startNewGame}
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
          </div>
        </div>
      )}

      <div
        className="relative w-full aspect-square bg-subtle border border-line rounded-xl p-2.5 grid grid-cols-4 grid-rows-4 gap-2 select-none touch-none"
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
            slideByDirection(0, dx > 0 ? 1 : -1);
          } else {
            slideByDirection(dy > 0 ? 1 : -1, 0);
          }
        }}
      >
        {board.map((val, idx) => {
          if (val === 0) {
            return (
              <div
                key={`blank-${idx}`}
                className="rounded-lg bg-canvas/40 border border-dashed border-line-subtle"
              />
            );
          }
          const inPlace = val === idx + 1;
          return (
            <button
              key={val}
              type="button"
              onClick={() => handleTileClick(idx)}
              className={`rounded-lg font-mono tabular-nums text-xl sm:text-2xl font-bold flex items-center justify-center transition-colors duration-100 cursor-pointer border ${
                inPlace
                  ? 'bg-accent text-accent-fg border-transparent'
                  : 'bg-surface text-ink-strong border-line hover:bg-hover hover:border-line-strong'
              }`}
            >
              {val}
            </button>
          );
        })}

        {paused && (
          <div className="absolute inset-0 bg-surface-glass backdrop-blur-xs rounded-xl flex items-center justify-center z-10">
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
        open={endModalOpen && won}
        outcome="won"
        title="Cleared"
        metric={`${moves} · ${formatTimeShort(elapsedMs)}`}
        onClose={() => setEndModalOpen(false)}
        onRestart={startNewGame}
      />
    </div>
  );
}
