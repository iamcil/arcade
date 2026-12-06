import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronsDown,
  Pause,
  Play,
  Repeat2,
  RotateCcw,
} from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playExplosionSound, playFlagSound, playRevealSound, playWinSound } from '../../lib/sound';
import {
  clearCompletedLines,
  createBag,
  createEmptyTetrisBoard,
  getGhostRow,
  isValidPosition,
  mergePieceToBoard,
  rotateMatrixCW,
  SHAPES,
  spawnPiece,
  TETRIS_COLS,
  TETRIS_ROWS,
  type ActivePiece,
  type TetrominoType,
} from '../../lib/tetris';
import { IconButton } from '../ui/IconButton';
import { GameEndModal } from './GameEndModal';

interface TetrisGameProps {
  hideStats: boolean;
  fullscreen: boolean;
  bestScore: number;
  onBestScoreChange: (score: number) => void;
}

interface TetrisSnapshot {
  board: (TetrominoType | null)[][];
  active: ActivePiece;
  nextType: TetrominoType;
  holdType: TetrominoType | null;
  canHold: boolean;
  bag: TetrominoType[];
  score: number;
  lines: number;
  level: number;
  status: 'idle' | 'playing' | 'paused' | 'over';
}

function getPieceFillClass(type: TetrominoType): string {
  switch (type) {
    case 'I':
    case 'T':
      return 'bg-accent border border-transparent';
    case 'O':
    case 'J':
      return 'bg-ink-secondary border border-ink-strong/20';
    case 'L':
    case 'S':
      return 'bg-ink-muted border border-line-strong';
    case 'Z':
      return 'bg-hover-strong border border-ink-strong';
  }
}

function createInitialSnapshot(): TetrisSnapshot {
  const bag = createBag();
  const firstType = bag.pop()!;
  const nextType = bag.pop()!;
  return {
    board: createEmptyTetrisBoard(),
    active: spawnPiece(firstType),
    nextType,
    holdType: null,
    canHold: true,
    bag,
    score: 0,
    lines: 0,
    level: 1,
    status: 'idle',
  };
}

function loadInitialSnapshot(): TetrisSnapshot {
  const saved = loadGameSession<TetrisSnapshot>('tetris');
  if (!saved || !saved.board || saved.board.length !== TETRIS_ROWS) {
    return createInitialSnapshot();
  }
  return {
    ...saved,
    status: saved.status === 'playing' ? 'paused' : saved.status,
  };
}

function MiniPiecePreview({ type }: { type: TetrominoType | null }) {
  const shape = type ? SHAPES[type] : null;
  return (
    <div className="h-10 sm:h-14 w-full bg-subtle border border-line-subtle rounded-lg flex items-center justify-center p-1 sm:p-2">
      {shape && type ? (
        <div
          className="grid gap-0.5"
          style={{ gridTemplateColumns: `repeat(${shape[0].length}, minmax(0, 1fr))` }}
        >
          {shape.map((row, r) =>
            row.map((val, c) => (
              <div
                key={`${r}-${c}`}
                className={`w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-[2px] ${
                  val ? getPieceFillClass(type) : 'bg-transparent'
                }`}
              />
            ))
          )}
        </div>
      ) : (
        <span className="font-mono text-2xs text-ink-faint">—</span>
      )}
    </div>
  );
}

export function TetrisGame({
  hideStats,
  fullscreen,
  bestScore,
  onBestScoreChange,
}: TetrisGameProps) {
  const stateRef = useRef<TetrisSnapshot>(loadInitialSnapshot());
  const [, setVersion] = useState(0);
  const [endModalOpen, setEndModalOpen] = useState(() => stateRef.current.status === 'over');
  const repeatTimerRef = useRef<{ timeout: number | null; interval: number | null }>({
    timeout: null,
    interval: null,
  });
  const boardTouchRef = useRef<{
    startX: number;
    startY: number;
    lastStepX: number;
    lastStepY: number;
    moved: boolean;
  } | null>(null);

  const clearRepeat = useCallback(() => {
    if (repeatTimerRef.current.timeout !== null) {
      window.clearTimeout(repeatTimerRef.current.timeout);
      repeatTimerRef.current.timeout = null;
    }
    if (repeatTimerRef.current.interval !== null) {
      window.clearInterval(repeatTimerRef.current.interval);
      repeatTimerRef.current.interval = null;
    }
  }, []);

  const startRepeat = useCallback(
    (action: () => void) => {
      clearRepeat();
      action();
      repeatTimerRef.current.timeout = window.setTimeout(() => {
        repeatTimerRef.current.interval = window.setInterval(action, 65);
      }, 170);
    },
    [clearRepeat]
  );

  const persist = useCallback((pauseIfPlaying = false) => {
    const s = stateRef.current;
    saveGameSession<TetrisSnapshot>('tetris', {
      ...s,
      status: pauseIfPlaying && s.status === 'playing' ? 'paused' : s.status,
    });
  }, []);

  const sync = useCallback(() => {
    setVersion((v) => v + 1);
    persist(false);
  }, [persist]);

  useEffect(() => {
    return () => {
      clearRepeat();
      persist(true);
    };
  }, [clearRepeat, persist]);

  const pullNextFromBag = (s: TetrisSnapshot): TetrominoType => {
    if (s.bag.length === 0) {
      s.bag = createBag();
    }
    return s.bag.pop()!;
  };

  const lockActivePiece = useCallback(
    (s: TetrisSnapshot, dropBonus = 0) => {
      const merged = mergePieceToBoard(s.board, s.active);
      const { board: clearedBoard, linesCleared } = clearCompletedLines(merged);
      const linePoints = [0, 100, 300, 500, 800][linesCleared] ?? 800;
      const gained = linePoints * s.level + dropBonus;
      const nextScore = s.score + gained;
      const nextLines = s.lines + linesCleared;
      const nextLevel = Math.floor(nextLines / 10) + 1;

      const upcomingType = s.nextType;
      const followingType = pullNextFromBag(s);
      const nextActive = spawnPiece(upcomingType);

      s.board = clearedBoard;
      s.score = nextScore;
      s.lines = nextLines;
      s.level = nextLevel;
      s.nextType = followingType;
      s.canHold = true;

      if (nextScore > bestScore) {
        onBestScoreChange(nextScore);
      }

      if (!isValidPosition(s.board, nextActive.matrix, nextActive.row, nextActive.col)) {
        s.active = nextActive;
        s.status = 'over';
        setEndModalOpen(true);
        playExplosionSound();
      } else {
        s.active = nextActive;
        if (linesCleared > 0) playWinSound();
        else playFlagSound(true);
      }
      sync();
    },
    [bestScore, onBestScoreChange, sync]
  );

  const stepDown = useCallback(
    (softDrop = false) => {
      const s = stateRef.current;
      if (s.status !== 'playing') return;
      if (isValidPosition(s.board, s.active.matrix, s.active.row + 1, s.active.col)) {
        s.active = { ...s.active, row: s.active.row + 1 };
        if (softDrop) {
          s.score += 1;
          if (s.score > bestScore) onBestScoreChange(s.score);
        }
        sync();
      } else {
        lockActivePiece(s, 0);
      }
    },
    [bestScore, lockActivePiece, onBestScoreChange, sync]
  );

  const moveHorizontal = useCallback(
    (dc: number) => {
      const s = stateRef.current;
      if (s.status !== 'playing') return;
      if (isValidPosition(s.board, s.active.matrix, s.active.row, s.active.col + dc)) {
        s.active = { ...s.active, col: s.active.col + dc };
        sync();
      }
    },
    [sync]
  );

  const rotateActive = useCallback(() => {
    const s = stateRef.current;
    if (s.status !== 'playing') return;
    const rotated = rotateMatrixCW(s.active.matrix);
    const kicks = [0, -1, 1, -2, 2];
    for (const kick of kicks) {
      if (isValidPosition(s.board, rotated, s.active.row, s.active.col + kick)) {
        s.active = { ...s.active, matrix: rotated, col: s.active.col + kick };
        playRevealSound(false);
        sync();
        return;
      }
    }
  }, [sync]);

  const hardDrop = useCallback(() => {
    const s = stateRef.current;
    if (s.status !== 'playing') return;
    const targetRow = getGhostRow(s.board, s.active);
    const distance = Math.max(0, targetRow - s.active.row);
    s.active = { ...s.active, row: targetRow };
    lockActivePiece(s, distance * 2);
  }, [lockActivePiece]);

  const holdActive = useCallback(() => {
    const s = stateRef.current;
    if (s.status !== 'playing' || !s.canHold) return;
    const currentType = s.active.type;
    if (s.holdType === null) {
      s.holdType = currentType;
      s.active = spawnPiece(s.nextType);
      s.nextType = pullNextFromBag(s);
    } else {
      const swapType = s.holdType;
      s.holdType = currentType;
      s.active = spawnPiece(swapType);
    }
    s.canHold = false;
    playFlagSound(false);
    sync();
  }, [sync]);

  const restart = useCallback(() => {
    const fresh = createInitialSnapshot();
    fresh.status = 'playing';
    stateRef.current = fresh;
    setEndModalOpen(false);
    sync();
  }, [sync]);

  const togglePlayPause = useCallback(() => {
    const s = stateRef.current;
    if (s.status === 'over') {
      restart();
      return;
    }
    if (s.status === 'idle' || s.status === 'paused') {
      s.status = 'playing';
    } else {
      s.status = 'paused';
    }
    sync();
  }, [restart, sync]);

  // Fixed dependency array so spinning or shifting never resets the gravity interval
  const currentStatus = stateRef.current.status;
  const currentLevel = stateRef.current.level;

  useEffect(() => {
    if (currentStatus !== 'playing') return;
    const speedMs = Math.max(110, 720 - (currentLevel - 1) * 60);
    const timer = window.setInterval(() => {
      stepDown(false);
    }, speedMs);
    return () => window.clearInterval(timer);
  }, [currentStatus, currentLevel, stepDown]);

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
        if (stateRef.current.status === 'playing' || stateRef.current.status === 'paused') {
          event.preventDefault();
          togglePlayPause();
        }
        return;
      }

      if (event.key === ' ') {
        if (target?.tagName === 'BUTTON') target.blur();
        const st = stateRef.current.status;
        if (st === 'idle' || st === 'paused') {
          event.preventDefault();
          togglePlayPause();
          return;
        }
        if (st === 'over') {
          event.preventDefault();
          restart();
          return;
        }
      }

      const key = event.key.toLowerCase();
      if (key === 'p') {
        event.preventDefault();
        togglePlayPause();
        return;
      }
      if (key === 'r') {
        event.preventDefault();
        restart();
        return;
      }

      if (stateRef.current.status !== 'playing') return;

      if (event.key === 'ArrowLeft' || key === 'a') {
        event.preventDefault();
        moveHorizontal(-1);
      } else if (event.key === 'ArrowRight' || key === 'd') {
        event.preventDefault();
        moveHorizontal(1);
      } else if (event.key === 'ArrowDown' || key === 's') {
        event.preventDefault();
        stepDown(true);
      } else if (event.key === 'ArrowUp' || key === 'w' || key === 'x') {
        event.preventDefault();
        rotateActive();
      } else if (event.key === ' ') {
        event.preventDefault();
        hardDrop();
      } else if (key === 'c' || event.key === 'Shift') {
        event.preventDefault();
        holdActive();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [endModalOpen, hardDrop, holdActive, moveHorizontal, restart, rotateActive, stepDown, togglePlayPause]);

  const s = stateRef.current;
  const ghostRow = getGhostRow(s.board, s.active);

  const activeCells = new Set<string>();
  const ghostCells = new Set<string>();

  if (s.status !== 'idle') {
    for (let r = 0; r < s.active.matrix.length; r++) {
      for (let c = 0; c < s.active.matrix[r].length; c++) {
        if (!s.active.matrix[r][c]) continue;
        activeCells.add(`${s.active.row + r},${s.active.col + c}`);
        ghostCells.add(`${ghostRow + r},${s.active.col + c}`);
      }
    }
  }

  return (
    <div className="w-full flex flex-col items-center gap-2.5 sm:gap-4">
      <div className="w-full flex flex-col-reverse sm:flex-row items-center sm:items-start justify-center gap-2.5 sm:gap-5">
        <div
          className="relative bg-surface border border-line rounded-xl p-1.5 sm:p-2 select-none touch-none"
          onPointerDown={(e) => {
            if (stateRef.current.status !== 'playing') return;
            boardTouchRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              lastStepX: e.clientX,
              lastStepY: e.clientY,
              moved: false,
            };
          }}
          onPointerMove={(e) => {
            const gesture = boardTouchRef.current;
            if (!gesture || stateRef.current.status !== 'playing') return;
            while (e.clientX - gesture.lastStepX >= 22) {
              moveHorizontal(1);
              gesture.lastStepX += 22;
              gesture.moved = true;
            }
            while (e.clientX - gesture.lastStepX <= -22) {
              moveHorizontal(-1);
              gesture.lastStepX -= 22;
              gesture.moved = true;
            }
            while (e.clientY - gesture.lastStepY >= 24) {
              stepDown(true);
              gesture.lastStepY += 24;
              gesture.moved = true;
            }
          }}
          onPointerUp={(e) => {
            const gesture = boardTouchRef.current;
            boardTouchRef.current = null;
            if (!gesture || stateRef.current.status !== 'playing') return;
            const dist = Math.hypot(e.clientX - gesture.startX, e.clientY - gesture.startY);
            if (!gesture.moved && dist < 12) {
              rotateActive();
            }
          }}
          onPointerCancel={() => {
            boardTouchRef.current = null;
          }}
        >
          <div
            className="grid gap-px bg-line-subtle p-px rounded-md"
            style={{ gridTemplateColumns: `repeat(${TETRIS_COLS}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: TETRIS_ROWS }, (_, r) =>
              Array.from({ length: TETRIS_COLS }, (__, c) => {
                const key = `${r},${c}`;
                const locked = s.board[r][c];
                const isActive = activeCells.has(key);
                const isGhost = !isActive && ghostCells.has(key);

                let cellClass = 'bg-canvas';
                if (isActive) {
                  cellClass = getPieceFillClass(s.active.type);
                } else if (locked) {
                  cellClass = getPieceFillClass(locked);
                } else if (isGhost) {
                  cellClass = 'bg-canvas border border-dashed border-line-strong';
                }

                return (
                  <div
                    key={key}
                    className={`w-[16px] h-[16px] sm:w-[22px] sm:h-[22px] rounded-[2px] ${cellClass}`}
                  />
                );
              })
            )}
          </div>

          {(s.status === 'idle' || s.status === 'paused') && (
            <div
              className="absolute inset-0 bg-surface-glass backdrop-blur-xs rounded-xl flex items-center justify-center"
              onPointerDown={(e) => e.stopPropagation()}
            >
              <IconButton
                variant="solid"
                size="lg"
                label={s.status === 'idle' ? 'Start' : 'Resume'}
                onClick={togglePlayPause}
              >
                <Play className="h-4 w-4" strokeWidth={1.75} />
              </IconButton>
            </div>
          )}
        </div>

        <div className="w-full max-w-[340px] sm:max-w-none sm:w-36 grid grid-cols-[auto_auto_1fr_auto] sm:flex sm:flex-col items-end sm:items-stretch gap-2 sm:gap-3">
          <div className="w-12 sm:w-full">
            <div className="text-2xs text-ink-subtle mb-0.5 sm:mb-1">Next</div>
            <MiniPiecePreview type={s.nextType} />
          </div>

          <button
            type="button"
            onClick={holdActive}
            disabled={s.status !== 'playing' || !s.canHold}
            aria-label="Hold piece"
            className="w-12 sm:w-full text-left cursor-pointer disabled:cursor-default disabled:opacity-60 touch-manipulation"
          >
            <div className="text-2xs text-ink-subtle mb-0.5 sm:mb-1">Hold</div>
            <MiniPiecePreview type={s.holdType} />
          </button>

          {!hideStats && !fullscreen ? (
            <div className="w-full bg-surface border border-line rounded-lg sm:rounded-xl px-2 py-1 sm:p-3 grid grid-cols-3 sm:grid-cols-1 gap-1.5 sm:gap-2 items-center">
              <div>
                <div className="text-2xs text-ink-subtle">Score</div>
                <div className="font-mono tabular-nums text-xs sm:text-base font-semibold text-ink-strong">
                  {s.score}
                </div>
              </div>
              <div>
                <div className="text-2xs text-ink-subtle">Best</div>
                <div className="font-mono tabular-nums text-xs sm:text-sm font-medium text-ink-secondary">
                  {Math.max(s.score, bestScore)}
                </div>
              </div>
              <div>
                <div className="text-2xs text-ink-subtle">L{s.level}</div>
                <div className="font-mono tabular-nums text-xs sm:text-sm text-ink-muted">
                  {s.lines}
                </div>
              </div>
            </div>
          ) : (
            <div />
          )}

          {!fullscreen && (
            <div className="flex sm:w-full items-center gap-1.5 sm:gap-2">
              <IconButton
                variant="outline"
                size="md"
                label={s.status === 'playing' ? 'Pause' : 'Play'}
                onClick={togglePlayPause}
                className="sm:flex-1"
              >
                {s.status === 'playing' ? (
                  <Pause className="h-4 w-4" strokeWidth={1.75} />
                ) : (
                  <Play className="h-4 w-4" strokeWidth={1.75} />
                )}
              </IconButton>
              <IconButton
                variant="solid"
                size="md"
                label="Reset"
                onClick={restart}
                className="sm:flex-1"
              >
                <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
              </IconButton>
            </div>
          )}
        </div>
      </div>

      <div className="w-full max-w-[340px] grid grid-cols-6 gap-1.5 sm:hidden">
        <IconButton
          variant="outline"
          size="lg"
          label="Hold"
          onPointerDown={(e) => {
            e.preventDefault();
            holdActive();
          }}
          className="w-full touch-none select-none"
        >
          <Repeat2 className="h-4 w-4" strokeWidth={1.75} />
        </IconButton>
        <IconButton
          variant="outline"
          size="lg"
          label="Left"
          onPointerDown={(e) => {
            e.preventDefault();
            startRepeat(() => moveHorizontal(-1));
          }}
          onPointerUp={clearRepeat}
          onPointerCancel={clearRepeat}
          onPointerLeave={clearRepeat}
          className="w-full touch-none select-none"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
        </IconButton>
        <IconButton
          variant="outline"
          size="lg"
          label="Rotate"
          onPointerDown={(e) => {
            e.preventDefault();
            rotateActive();
          }}
          className="w-full touch-none select-none"
        >
          <ArrowUp className="h-4 w-4" strokeWidth={1.75} />
        </IconButton>
        <IconButton
          variant="outline"
          size="lg"
          label="Down"
          onPointerDown={(e) => {
            e.preventDefault();
            startRepeat(() => stepDown(true));
          }}
          onPointerUp={clearRepeat}
          onPointerCancel={clearRepeat}
          onPointerLeave={clearRepeat}
          className="w-full touch-none select-none"
        >
          <ArrowDown className="h-4 w-4" strokeWidth={1.75} />
        </IconButton>
        <IconButton
          variant="outline"
          size="lg"
          label="Right"
          onPointerDown={(e) => {
            e.preventDefault();
            startRepeat(() => moveHorizontal(1));
          }}
          onPointerUp={clearRepeat}
          onPointerCancel={clearRepeat}
          onPointerLeave={clearRepeat}
          className="w-full touch-none select-none"
        >
          <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
        </IconButton>
        <IconButton
          variant="solid"
          size="lg"
          label="Drop"
          onPointerDown={(e) => {
            e.preventDefault();
            hardDrop();
          }}
          className="w-full touch-none select-none"
        >
          <ChevronsDown className="h-4 w-4" strokeWidth={1.75} />
        </IconButton>
      </div>

      <GameEndModal
        open={endModalOpen && s.status === 'over'}
        outcome="lost"
        title="Game Over"
        metric={String(s.score)}
        onClose={() => setEndModalOpen(false)}
        onRestart={restart}
      />
    </div>
  );
}
