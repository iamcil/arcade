import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playExplosionSound, playRevealSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { GameEndModal } from './GameEndModal';

interface SnakeGameProps {
  hideStats: boolean;
  fullscreen: boolean;
  bestScore: number;
  onBestScoreChange: (score: number) => void;
}

type Point = { x: number; y: number };
type SnakeDir = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

interface SnakeSession {
  snake: Point[];
  food: Point;
  score: number;
  dir: SnakeDir;
  status: 'idle' | 'playing' | 'paused' | 'over';
}

const GRID_SIZE = 20;

const OPPOSITE_DIR: Record<SnakeDir, SnakeDir> = {
  UP: 'DOWN',
  DOWN: 'UP',
  LEFT: 'RIGHT',
  RIGHT: 'LEFT',
};

function spawnFood(snake: Point[]): Point {
  const occupied = new Set(snake.map((p) => `${p.x},${p.y}`));
  const free: Point[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (!occupied.has(`${x},${y}`)) {
        free.push({ x, y });
      }
    }
  }
  if (free.length === 0) return { x: 0, y: 0 };
  return free[Math.floor(Math.random() * free.length)];
}

function createInitialSnake(): Point[] {
  return [
    { x: 10, y: 10 },
    { x: 9, y: 10 },
    { x: 8, y: 10 },
  ];
}

export function SnakeGame({
  hideStats,
  fullscreen,
  bestScore,
  onBestScoreChange,
}: SnakeGameProps) {
  const saved = useRef(loadGameSession<SnakeSession>('snake')).current;

  const [snake, setSnake] = useState<Point[]>(() =>
    saved?.snake?.length ? saved.snake : createInitialSnake()
  );
  const [food, setFood] = useState<Point>(() =>
    saved?.food ? saved.food : spawnFood(createInitialSnake())
  );
  const [score, setScore] = useState<number>(saved?.score ?? 0);
  const [status, setStatus] = useState<'idle' | 'playing' | 'paused' | 'over'>(
    saved?.status === 'playing' ? 'paused' : (saved?.status ?? 'idle')
  );
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.status === 'over');

  const dirRef = useRef<SnakeDir>(saved?.dir ?? 'RIGHT');
  const queueRef = useRef<SnakeDir[]>([]);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const latestRef = useRef({ snake, food, score, status });
  latestRef.current = { snake, food, score, status };

  useEffect(() => {
    saveGameSession<SnakeSession>('snake', {
      snake,
      food,
      score,
      dir: dirRef.current,
      status,
    });
  }, [snake, food, score, status]);

  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveGameSession<SnakeSession>('snake', {
        snake: cur.snake,
        food: cur.food,
        score: cur.score,
        dir: dirRef.current,
        status: cur.status === 'playing' ? 'paused' : cur.status,
      });
    };
  }, []);

  const resetGame = useCallback((autoPlay = true) => {
    const initial = createInitialSnake();
    setSnake(initial);
    setFood(spawnFood(initial));
    setScore(0);
    dirRef.current = 'RIGHT';
    queueRef.current = [];
    setEndModalOpen(false);
    setStatus(autoPlay ? 'playing' : 'idle');
  }, []);

  const queueDirection = useCallback((nextDir: SnakeDir) => {
    setStatus((prev) => (prev === 'idle' ? 'playing' : prev));
    const lastPlanned =
      queueRef.current.length > 0
        ? queueRef.current[queueRef.current.length - 1]
        : dirRef.current;
    if (nextDir === lastPlanned || OPPOSITE_DIR[lastPlanned] === nextDir) {
      return;
    }
    if (queueRef.current.length < 2) {
      queueRef.current.push(nextDir);
    }
  }, []);

  useEffect(() => {
    if (status !== 'playing') return;
    const tickMs = Math.max(68, 125 - Math.floor(score / 3) * 4);

    const timer = window.setInterval(() => {
      if (queueRef.current.length > 0) {
        dirRef.current = queueRef.current.shift()!;
      }

      setSnake((prevSnake) => {
        const head = prevSnake[0];
        const dir = dirRef.current;
        const nextHead: Point = {
          x: head.x + (dir === 'RIGHT' ? 1 : dir === 'LEFT' ? -1 : 0),
          y: head.y + (dir === 'DOWN' ? 1 : dir === 'UP' ? -1 : 0),
        };

        const hitWall =
          nextHead.x < 0 ||
          nextHead.x >= GRID_SIZE ||
          nextHead.y < 0 ||
          nextHead.y >= GRID_SIZE;

        const eating = nextHead.x === food.x && nextHead.y === food.y;
        const bodyToCheck = eating ? prevSnake : prevSnake.slice(0, -1);
        const hitSelf = bodyToCheck.some(
          (seg) => seg.x === nextHead.x && seg.y === nextHead.y
        );

        if (hitWall || hitSelf) {
          setStatus('over');
          setEndModalOpen(true);
          playExplosionSound();
          return prevSnake;
        }

        const nextSnake = [nextHead, ...prevSnake];
        if (!eating) {
          nextSnake.pop();
        } else {
          const nextScore = score + 1;
          setScore(nextScore);
          if (nextScore > bestScore) {
            onBestScoreChange(nextScore);
          }
          setFood(spawnFood(nextSnake));
          playRevealSound(true);
        }

        return nextSnake;
      });
    }, tickMs);

    return () => window.clearInterval(timer);
  }, [bestScore, food, onBestScoreChange, score, status]);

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
        if (status === 'playing' || status === 'paused') {
          event.preventDefault();
          setStatus((s) => (s === 'playing' ? 'paused' : 'playing'));
        }
        return;
      }

      const key = event.key.toLowerCase();
      if (key === 'r') {
        event.preventDefault();
        resetGame(true);
        return;
      }

      if (key === ' ' || key === 'p') {
        if (target?.tagName === 'BUTTON') target.blur();
        event.preventDefault();
        if (status === 'over') resetGame(true);
        else if (status === 'playing') setStatus('paused');
        else setStatus('playing');
        return;
      }

      if (status === 'paused' || status === 'over') return;

      if (event.key === 'ArrowUp' || key === 'w') {
        event.preventDefault();
        queueDirection('UP');
      } else if (event.key === 'ArrowDown' || key === 's') {
        event.preventDefault();
        queueDirection('DOWN');
      } else if (event.key === 'ArrowLeft' || key === 'a') {
        event.preventDefault();
        queueDirection('LEFT');
      } else if (event.key === 'ArrowRight' || key === 'd') {
        event.preventDefault();
        queueDirection('RIGHT');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [endModalOpen, queueDirection, resetGame, status]);

  const segmentSet = new Set(snake.slice(1).map((p) => `${p.x},${p.y}`));
  const headKey = `${snake[0].x},${snake[0].y}`;
  const foodKey = `${food.x},${food.y}`;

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
              label={status === 'playing' ? 'Pause' : 'Play'}
              onClick={() => {
                if (status === 'over') resetGame(true);
                else setStatus((s) => (s === 'playing' ? 'paused' : 'playing'));
              }}
            >
              {status === 'playing' ? (
                <Pause className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Play className="h-4 w-4" strokeWidth={1.75} />
              )}
            </IconButton>
            <IconButton
              variant="solid"
              size="md"
              label="Reset"
              onClick={() => resetGame(true)}
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
          </div>
        </div>
      )}

      <div
        className="relative w-full max-w-[300px] sm:max-w-[360px] aspect-square bg-surface border border-line rounded-xl p-2 touch-none select-none"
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
          if (Math.max(Math.abs(dx), Math.abs(dy)) < 20) return;
          if (Math.abs(dx) > Math.abs(dy)) {
            queueDirection(dx > 0 ? 'RIGHT' : 'LEFT');
          } else {
            queueDirection(dy > 0 ? 'DOWN' : 'UP');
          }
        }}
      >
        <div
          className="w-full h-full grid gap-px bg-canvas rounded-lg overflow-hidden"
          style={{
            gridTemplateColumns: `repeat(${GRID_SIZE}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${GRID_SIZE}, minmax(0, 1fr))`,
          }}
        >
          {Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, idx) => {
            const x = idx % GRID_SIZE;
            const y = Math.floor(idx / GRID_SIZE);
            const key = `${x},${y}`;
            const isHead = key === headKey;
            const isBody = segmentSet.has(key);
            const isFood = key === foodKey;

            return (
              <div key={key} className="flex items-center justify-center bg-canvas">
                {isHead ? (
                  <div className="w-full h-full bg-accent rounded-[3px]" />
                ) : isBody ? (
                  <div className="w-[88%] h-[88%] bg-ink-secondary rounded-[2px]" />
                ) : isFood ? (
                  <div className="w-[70%] h-[70%] rounded-full border-2 border-ink-strong bg-subtle" />
                ) : null}
              </div>
            );
          })}
        </div>

        {(status === 'idle' || status === 'paused') && (
          <div className="absolute inset-0 bg-surface-glass backdrop-blur-xs rounded-xl flex items-center justify-center">
            <IconButton
              variant="solid"
              size="lg"
              label={status === 'idle' ? 'Start' : 'Resume'}
              onClick={() => setStatus('playing')}
            >
              <Play className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-1.5 sm:hidden">
        <div />
        <IconButton
          variant="outline"
          size="lg"
          label="Up"
          onPointerDown={(e) => {
            e.preventDefault();
            queueDirection('UP');
          }}
          className="touch-none select-none"
        >
          <ArrowUp className="h-4 w-4" strokeWidth={1.75} />
        </IconButton>
        <div />
        <IconButton
          variant="outline"
          size="lg"
          label="Left"
          onPointerDown={(e) => {
            e.preventDefault();
            queueDirection('LEFT');
          }}
          className="touch-none select-none"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
        </IconButton>
        <IconButton
          variant="outline"
          size="lg"
          label="Down"
          onPointerDown={(e) => {
            e.preventDefault();
            queueDirection('DOWN');
          }}
          className="touch-none select-none"
        >
          <ArrowDown className="h-4 w-4" strokeWidth={1.75} />
        </IconButton>
        <IconButton
          variant="outline"
          size="lg"
          label="Right"
          onPointerDown={(e) => {
            e.preventDefault();
            queueDirection('RIGHT');
          }}
          className="touch-none select-none"
        >
          <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
        </IconButton>
      </div>

      <GameEndModal
        open={endModalOpen && status === 'over'}
        outcome="lost"
        title="Game Over"
        metric={String(score)}
        onClose={() => setEndModalOpen(false)}
        onRestart={() => resetGame(true)}
      />
    </div>
  );
}
