import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Flag,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Timer,
} from 'lucide-react';
import { DEFAULT_CUSTOM_CONFIG, DIFFICULTY_PRESETS } from '../../lib/constants';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import {
  chordCell,
  computeThreeBv,
  countFlags,
  createEmptyBoard,
  placeMines,
  revealCell,
  toggleFlagCell,
} from '../../lib/minesweeper';
import {
  playExplosionSound,
  playFlagSound,
  playRevealSound,
  playWinSound,
} from '../../lib/sound';
import type {
  BoardConfig,
  CellState,
  DifficultyId,
  GameStatus,
} from '../../types/game';
import { IconButton } from '../ui/IconButton';
import { SelectDropdown, type SelectOption } from '../ui/SelectDropdown';
import { CustomBoardModal } from './CustomBoardModal';
import { GameEndModal } from './GameEndModal';
import { MinesweeperBoard } from './MinesweeperBoard';

interface MinesweeperGameProps {
  hideStats: boolean;
  fullscreen: boolean;
  bestMsByDifficulty: Partial<Record<Exclude<DifficultyId, 'custom'>, number>>;
  onWin: (difficulty: DifficultyId, elapsedMs: number) => void;
}

interface MinesweeperSession {
  difficulty: DifficultyId;
  customConfig: BoardConfig;
  board: CellState[][];
  status: GameStatus;
  elapsedMs: number;
  threeBv: number;
  paused: boolean;
}

export function formatTimeShort(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function MinesweeperGame({
  hideStats,
  fullscreen,
  bestMsByDifficulty,
  onWin,
}: MinesweeperGameProps) {
  const saved = useRef(loadGameSession<MinesweeperSession>('minesweeper')).current;

  const initialDifficulty: DifficultyId =
    saved?.difficulty === 'beginner' ||
    saved?.difficulty === 'intermediate' ||
    saved?.difficulty === 'custom'
      ? saved.difficulty
      : 'beginner';

  const [difficulty, setDifficulty] = useState<DifficultyId>(initialDifficulty);
  const [customConfig, setCustomConfig] = useState<BoardConfig>(
    saved?.customConfig ?? DEFAULT_CUSTOM_CONFIG
  );
  const config = difficulty === 'custom' ? customConfig : DIFFICULTY_PRESETS[difficulty];

  const [board, setBoard] = useState<CellState[][]>(() =>
    saved?.board && saved.board.length === config.rows && saved.board[0]?.length === config.cols
      ? saved.board
      : createEmptyBoard(config.rows, config.cols)
  );
  const [status, setStatus] = useState<GameStatus>(saved?.status ?? 'idle');
  const [paused, setPaused] = useState<boolean>(
    saved?.status === 'playing' ? true : false
  );
  const [elapsedMs, setElapsedMs] = useState<number>(saved?.elapsedMs ?? 0);
  const [threeBv, setThreeBv] = useState<number>(saved?.threeBv ?? 0);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [endModalOpen, setEndModalOpen] = useState<boolean>(
    saved?.status === 'won' || saved?.status === 'lost'
  );
  const [cursor, setCursor] = useState<{ row: number; col: number } | null>(null);
  const [flagMode, setFlagMode] = useState(false);

  const startTimeRef = useRef<number | null>(null);
  const latestRef = useRef<MinesweeperSession>({
    difficulty,
    customConfig,
    board,
    status,
    elapsedMs,
    threeBv,
    paused,
  });

  latestRef.current = {
    difficulty,
    customConfig,
    board,
    status,
    elapsedMs,
    threeBv,
    paused,
  };

  useEffect(() => {
    saveGameSession('minesweeper', latestRef.current);
  }, [difficulty, customConfig, board, status, elapsedMs, threeBv, paused]);

  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveGameSession('minesweeper', {
        ...cur,
        paused: cur.status === 'playing' ? true : cur.paused,
      });
    };
  }, []);

  useEffect(() => {
    if (status !== 'playing' || paused) return;
    startTimeRef.current = performance.now() - elapsedMs;
    const interval = window.setInterval(() => {
      if (startTimeRef.current !== null) {
        setElapsedMs(Math.max(0, Math.floor(performance.now() - startTimeRef.current)));
      }
    }, 250);
    return () => window.clearInterval(interval);
  }, [status, paused, elapsedMs]);

  const startNewGame = useCallback((nextConfig: BoardConfig) => {
    startTimeRef.current = null;
    setBoard(createEmptyBoard(nextConfig.rows, nextConfig.cols));
    setStatus('idle');
    setPaused(false);
    setElapsedMs(0);
    setThreeBv(0);
    setEndModalOpen(false);
    setCursor(null);
  }, []);

  const handleSelectDifficulty = useCallback(
    (id: DifficultyId) => {
      if (id === 'custom') {
        setCustomModalOpen(true);
        return;
      }
      setDifficulty(id);
      startNewGame(DIFFICULTY_PRESETS[id]);
    },
    [startNewGame]
  );

  const handleApplyCustom = useCallback(
    (nextCustom: BoardConfig) => {
      setCustomConfig(nextCustom);
      setDifficulty('custom');
      startNewGame(nextCustom);
    },
    [startNewGame]
  );

  const finishRound = useCallback(
    (outcome: 'won' | 'lost', finalElapsed: number) => {
      setStatus(outcome);
      setPaused(false);
      setElapsedMs(finalElapsed);
      setEndModalOpen(true);
      if (outcome === 'won') {
        playWinSound();
        onWin(config.id, finalElapsed);
      } else {
        playExplosionSound();
      }
    },
    [config.id, onWin]
  );

  const handleCellPrimary = useCallback(
    (row: number, col: number) => {
      if (paused || status === 'won' || status === 'lost') return;

      let workingBoard = board;
      let workingThreeBv = threeBv;

      if (status === 'idle') {
        workingBoard = placeMines(board, config.mines, row, col);
        workingThreeBv = computeThreeBv(workingBoard);
        setThreeBv(workingThreeBv);
        startTimeRef.current = performance.now();
        setStatus('playing');
      }

      const outcome = revealCell(workingBoard, row, col);
      setBoard(outcome.board);

      if (outcome.status === 'won' || outcome.status === 'lost') {
        const finalMs =
          startTimeRef.current !== null
            ? Math.max(100, Math.floor(performance.now() - startTimeRef.current))
            : elapsedMs;
        finishRound(outcome.status, finalMs);
      } else if (outcome.revealedDelta > 0) {
        playRevealSound(outcome.revealedDelta > 3);
      }
    },
    [board, config.mines, elapsedMs, finishRound, paused, status, threeBv]
  );

  const handleCellFlag = useCallback(
    (row: number, col: number) => {
      if (paused || status === 'won' || status === 'lost') return;
      const result = toggleFlagCell(board, row, col, false);
      if (!result.changed) return;
      setBoard(result.board);
      playFlagSound(result.isNowFlagged);
    },
    [board, paused, status]
  );

  const handleCellChord = useCallback(
    (row: number, col: number) => {
      if (paused || status !== 'playing') return;
      const outcome = chordCell(board, row, col);
      if (outcome.board === board) return;
      setBoard(outcome.board);

      if (outcome.status === 'won' || outcome.status === 'lost') {
        const finalMs =
          startTimeRef.current !== null
            ? Math.max(100, Math.floor(performance.now() - startTimeRef.current))
            : elapsedMs;
        finishRound(outcome.status, finalMs);
      } else if (outcome.revealedDelta > 0) {
        playRevealSound(outcome.revealedDelta > 3);
      }
    },
    [board, elapsedMs, finishRound, paused, status]
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (customModalOpen || endModalOpen) return;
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
        if (status === 'playing') {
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
        if (status === 'won' || status === 'lost') {
          event.preventDefault();
          startNewGame(config);
          return;
        }
      }

      if (paused) return;

      const key = event.key.toLowerCase();
      if (key === 'r') {
        event.preventDefault();
        startNewGame(config);
        return;
      }

      const moveDelta: Record<string, [number, number]> = {
        arrowup: [-1, 0],
        w: [-1, 0],
        arrowdown: [1, 0],
        s: [1, 0],
        arrowleft: [0, -1],
        a: [0, -1],
        arrowright: [0, 1],
        d: [0, 1],
      };

      if (key in moveDelta) {
        event.preventDefault();
        const [dr, dc] = moveDelta[key];
        setCursor((prev) => {
          const base = prev ?? { row: 0, col: 0 };
          return {
            row: Math.max(0, Math.min(config.rows - 1, base.row + dr)),
            col: Math.max(0, Math.min(config.cols - 1, base.col + dc)),
          };
        });
        return;
      }

      if ((key === ' ' || key === 'enter') && cursor) {
        event.preventDefault();
        const cell = board[cursor.row]?.[cursor.col];
        if (!cell) return;
        if (cell.isRevealed) handleCellChord(cursor.row, cursor.col);
        else handleCellPrimary(cursor.row, cursor.col);
      } else if (key === 'f' && cursor) {
        event.preventDefault();
        handleCellFlag(cursor.row, cursor.col);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    board,
    config,
    cursor,
    customModalOpen,
    endModalOpen,
    handleCellChord,
    handleCellFlag,
    handleCellPrimary,
    paused,
    startNewGame,
    status,
  ]);

  const minesRemaining = config.mines - countFlags(board);
  const bestForPreset =
    difficulty !== 'custom' ? bestMsByDifficulty[difficulty] : undefined;

  const difficultyOptions: SelectOption<DifficultyId>[] = [
    { value: 'beginner', label: '9×9', meta: '10' },
    { value: 'intermediate', label: '16×16', meta: '40' },
    {
      value: 'custom',
      label: 'Custom',
      meta:
        difficulty === 'custom'
          ? `${config.cols}×${config.rows}`
          : undefined,
    },
  ];

  return (
    <div className="w-full flex flex-col items-center gap-4">
      {!fullscreen && (
        <div className="w-full flex flex-wrap items-center justify-between gap-3">
          {!hideStats ? (
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5">
                <Flag className="h-4 w-4 text-ink-subtle" strokeWidth={1.75} />
                <span className="font-mono tabular-nums text-base font-semibold text-ink-strong">
                  {String(minesRemaining).padStart(2, '0')}
                </span>
              </div>
              <div className="h-4 w-px bg-line-subtle" aria-hidden="true" />
              <div className="flex items-center gap-1.5">
                <Timer className="h-4 w-4 text-ink-subtle" strokeWidth={1.75} />
                <span className="font-mono tabular-nums text-base font-semibold text-ink-strong">
                  {formatTimeShort(elapsedMs)}
                </span>
              </div>
              {bestForPreset !== undefined && (
                <>
                  <div className="h-4 w-px bg-line-subtle hidden sm:block" aria-hidden="true" />
                  <span className="hidden sm:inline font-mono tabular-nums text-xs text-ink-subtle">
                    {formatTimeShort(bestForPreset)}
                  </span>
                </>
              )}
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-1.5 sm:gap-2">
            <SelectDropdown
              value={difficulty}
              options={difficultyOptions}
              onChange={handleSelectDifficulty}
              ariaLabel="Select difficulty"
              className="w-24 sm:w-28"
            />

            <IconButton
              variant={flagMode ? 'solid' : 'outline'}
              size="lg"
              label={flagMode ? 'Reveal mode' : 'Flag mode'}
              onClick={() => setFlagMode((prev) => !prev)}
            >
              <Flag className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>

            {difficulty === 'custom' && (
              <IconButton
                variant="outline"
                size="lg"
                label="Custom board"
                onClick={() => setCustomModalOpen(true)}
              >
                <SlidersHorizontal className="h-4 w-4" strokeWidth={1.75} />
              </IconButton>
            )}

            {status === 'playing' && (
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
              label="Reset"
              onClick={() => startNewGame(config)}
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
          </div>
        </div>
      )}

      <div className="relative w-full flex justify-center">
        <MinesweeperBoard
          board={board}
          status={status}
          highlightChords={true}
          flagMode={flagMode}
          cursor={cursor}
          onCellPrimary={handleCellPrimary}
          onCellFlag={handleCellFlag}
          onCellChord={handleCellChord}
          onCursorChange={(row, col) => setCursor({ row, col })}
        />

        {paused && (
          <div className="absolute inset-0 bg-surface-glass backdrop-blur-xs rounded-xl flex items-center justify-center z-20">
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

      <CustomBoardModal
        open={customModalOpen}
        initialConfig={customConfig}
        onClose={() => setCustomModalOpen(false)}
        onApply={handleApplyCustom}
      />

      <GameEndModal
        open={endModalOpen && (status === 'won' || status === 'lost')}
        outcome={status === 'won' ? 'won' : 'lost'}
        title={status === 'won' ? 'Cleared' : 'Game Over'}
        metric={formatTimeShort(elapsedMs)}
        onClose={() => setEndModalOpen(false)}
        onRestart={() => startNewGame(config)}
      />
    </div>
  );
}
