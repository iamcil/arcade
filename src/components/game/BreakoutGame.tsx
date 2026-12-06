import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Pause, Play, RotateCcw } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import {
  playExplosionSound,
  playFlagSound,
  playRevealSound,
  playWinSound,
} from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { GameEndModal } from './GameEndModal';

interface BreakoutGameProps {
  hideStats: boolean;
  fullscreen: boolean;
  bestScore: number;
  onBestScoreChange: (score: number) => void;
}

interface Brick {
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  row: number;
}

interface BreakoutSession {
  score: number;
  lives: number;
  level: number;
  paddleX: number;
  ballX: number;
  ballY: number;
  ballVx: number;
  ballVy: number;
  ballStuck: boolean;
  bricks: Brick[];
  status: 'idle' | 'playing' | 'paused' | 'over';
}

const CANVAS_SIZE = 420;
const PADDLE_W = 78;
const PADDLE_H = 10;
const PADDLE_Y = CANVAS_SIZE - 26;
const PADDLE_SPEED = 6.8;
const BALL_R = 5.5;
const BRICK_ROWS = 5;
const BRICK_COLS = 8;
const BRICK_GAP = 6;
const BRICK_PAD_X = 18;
const BRICK_TOP_Y = 38;
const BRICK_H = 14;
const FIXED_STEP_MS = 1000 / 60;

function createBricks(): Brick[] {
  const totalGap = BRICK_GAP * (BRICK_COLS - 1);
  const brickW = (CANVAS_SIZE - BRICK_PAD_X * 2 - totalGap) / BRICK_COLS;
  const bricks: Brick[] = [];

  for (let r = 0; r < BRICK_ROWS; r++) {
    const maxHp = r === 0 ? 2 : 1;
    for (let c = 0; c < BRICK_COLS; c++) {
      bricks.push({
        x: BRICK_PAD_X + c * (brickW + BRICK_GAP),
        y: BRICK_TOP_Y + r * (BRICK_H + BRICK_GAP),
        w: brickW,
        h: BRICK_H,
        hp: maxHp,
        maxHp,
        row: r,
      });
    }
  }
  return bricks;
}

function getBallSpeed(level: number): number {
  return Math.min(7.2, 4.6 + (level - 1) * 0.38);
}

export function BreakoutGame({
  hideStats,
  fullscreen,
  bestScore,
  onBestScoreChange,
}: BreakoutGameProps) {
  const saved = useRef(loadGameSession<BreakoutSession>('breakout')).current;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'idle' | 'playing' | 'paused' | 'over'>(
    saved?.status === 'playing' ? 'paused' : (saved?.status ?? 'idle')
  );
  const [score, setScore] = useState<number>(saved?.score ?? 0);
  const [lives, setLives] = useState<number>(saved?.lives ?? 3);
  const [level, setLevel] = useState<number>(saved?.level ?? 1);
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.status === 'over');

  const initialPaddleX = saved?.paddleX ?? (CANVAS_SIZE - PADDLE_W) / 2;
  const gameRef = useRef({
    score: saved?.score ?? 0,
    lives: saved?.lives ?? 3,
    level: saved?.level ?? 1,
    paddleX: initialPaddleX,
    ballX: saved?.ballX ?? initialPaddleX + PADDLE_W / 2,
    ballY: saved?.ballY ?? PADDLE_Y - BALL_R - 1,
    ballVx: saved?.ballVx ?? 0,
    ballVy: saved?.ballVy ?? 0,
    ballStuck: saved?.ballStuck ?? true,
    bricks:
      saved?.bricks && Array.isArray(saved.bricks) && saved.bricks.length > 0
        ? saved.bricks
        : createBricks(),
    keys: { left: false, right: false },
  });

  const statusRef = useRef(status);
  statusRef.current = status;

  const endModalOpenRef = useRef(endModalOpen);
  endModalOpenRef.current = endModalOpen;

  const bestScoreRef = useRef(bestScore);
  bestScoreRef.current = bestScore;

  const onBestRef = useRef(onBestScoreChange);
  onBestRef.current = onBestScoreChange;

  const persistSession = useCallback((pauseIfPlaying = false) => {
    const g = gameRef.current;
    const curStatus = statusRef.current;
    saveGameSession<BreakoutSession>('breakout', {
      score: g.score,
      lives: g.lives,
      level: g.level,
      paddleX: g.paddleX,
      ballX: g.ballX,
      ballY: g.ballY,
      ballVx: g.ballVx,
      ballVy: g.ballVy,
      ballStuck: g.ballStuck,
      bricks: g.bricks,
      status: pauseIfPlaying && curStatus === 'playing' ? 'paused' : curStatus,
    });
  }, []);

  useEffect(() => {
    persistSession(false);
  }, [status, score, lives, level, persistSession]);

  useEffect(() => {
    return () => persistSession(true);
  }, [persistSession]);

  const launchBall = useCallback(() => {
    const g = gameRef.current;
    if (!g.ballStuck) return;
    const speed = getBallSpeed(g.level);
    const angleDeg = (Math.random() < 0.5 ? -1 : 1) * (18 + Math.random() * 14);
    const rad = (angleDeg * Math.PI) / 180;
    g.ballVx = Math.sin(rad) * speed;
    g.ballVy = -Math.cos(rad) * speed;
    g.ballStuck = false;
    playRevealSound(false);
  }, []);

  const resetGame = useCallback(
    (autoPlay = true, autoLaunch = false) => {
      const g = gameRef.current;
      const startPaddleX = (CANVAS_SIZE - PADDLE_W) / 2;
      g.score = 0;
      g.lives = 3;
      g.level = 1;
      g.paddleX = startPaddleX;
      g.ballX = startPaddleX + PADDLE_W / 2;
      g.ballY = PADDLE_Y - BALL_R - 1;
      g.ballVx = 0;
      g.ballVy = 0;
      g.ballStuck = true;
      g.bricks = createBricks();
      g.keys.left = false;
      g.keys.right = false;

      setScore(0);
      setLives(3);
      setLevel(1);
      setEndModalOpen(false);
      setStatus(autoPlay ? 'playing' : 'idle');

      if (autoPlay && autoLaunch) {
        launchBall();
      }
    },
    [launchBall]
  );

  const handlePrimaryAction = useCallback(() => {
    const cur = statusRef.current;
    if (cur === 'idle') {
      setStatus('playing');
      launchBall();
      return;
    }
    if (cur === 'paused') {
      setStatus('playing');
      return;
    }
    if (cur === 'over') {
      resetGame(true, true);
      return;
    }
    if (cur === 'playing' && gameRef.current.ballStuck) {
      launchBall();
    }
  }, [launchBall, resetGame]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (endModalOpenRef.current) return;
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
        if (statusRef.current === 'playing' || statusRef.current === 'paused') {
          event.preventDefault();
          setStatus((s) => (s === 'playing' ? 'paused' : 'playing'));
        }
        return;
      }

      const key = event.key.toLowerCase();
      if (key === 'r') {
        event.preventDefault();
        resetGame(true, false);
        return;
      }

      if (event.key === ' ') {
        event.preventDefault();
        if (target?.tagName === 'BUTTON') target.blur();
        handlePrimaryAction();
        return;
      }

      if (event.key === 'ArrowLeft' || key === 'a') {
        event.preventDefault();
        gameRef.current.keys.left = true;
      } else if (event.key === 'ArrowRight' || key === 'd') {
        event.preventDefault();
        gameRef.current.keys.right = true;
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (event.key === 'ArrowLeft' || key === 'a') {
        gameRef.current.keys.left = false;
      } else if (event.key === 'ArrowRight' || key === 'd') {
        gameRef.current.keys.right = false;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [handlePrimaryAction, resetGame]);

  const movePaddleToClientX = useCallback((clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((clientX - rect.left) / rect.width) * CANVAS_SIZE;
    const nextX = Math.max(
      4,
      Math.min(CANVAS_SIZE - PADDLE_W - 4, relX - PADDLE_W / 2)
    );
    gameRef.current.paddleX = nextX;
    if (gameRef.current.ballStuck) {
      gameRef.current.ballX = nextX + PADDLE_W / 2;
    }
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;

    const getPalette = () => {
      const styles = getComputedStyle(document.documentElement);
      return {
        bg: styles.getPropertyValue('--bg-surface').trim() || '#ffffff',
        subtleBg: styles.getPropertyValue('--bg-subtle').trim() || '#f5f5f5',
        ink: styles.getPropertyValue('--text-strong').trim() || '#171717',
        secondary: styles.getPropertyValue('--text-secondary').trim() || '#525252',
        muted: styles.getPropertyValue('--text-muted').trim() || '#737373',
        line: styles.getPropertyValue('--border-default').trim() || '#e5e5e5',
        lineStrong: styles.getPropertyValue('--border-strong').trim() || '#d4d4d4',
      };
    };

    const stepPhysics = () => {
      const g = gameRef.current;

      if (g.keys.left) {
        g.paddleX = Math.max(4, g.paddleX - PADDLE_SPEED);
      }
      if (g.keys.right) {
        g.paddleX = Math.min(CANVAS_SIZE - PADDLE_W - 4, g.paddleX + PADDLE_SPEED);
      }

      if (g.ballStuck) {
        g.ballX = g.paddleX + PADDLE_W / 2;
        g.ballY = PADDLE_Y - BALL_R - 1;
        return;
      }

      g.ballX += g.ballVx;
      g.ballY += g.ballVy;

      // Wall collisions
      if (g.ballX - BALL_R <= 0) {
        g.ballX = BALL_R;
        g.ballVx = Math.abs(g.ballVx);
        playRevealSound(false);
      } else if (g.ballX + BALL_R >= CANVAS_SIZE) {
        g.ballX = CANVAS_SIZE - BALL_R;
        g.ballVx = -Math.abs(g.ballVx);
        playRevealSound(false);
      }

      if (g.ballY - BALL_R <= 0) {
        g.ballY = BALL_R;
        g.ballVy = Math.abs(g.ballVy);
        playRevealSound(false);
      }

      // Paddle collision
      if (
        g.ballVy > 0 &&
        g.ballY + BALL_R >= PADDLE_Y &&
        g.ballY - BALL_R <= PADDLE_Y + PADDLE_H &&
        g.ballX + BALL_R >= g.paddleX &&
        g.ballX - BALL_R <= g.paddleX + PADDLE_W
      ) {
        const hitRatio = Math.max(
          -1,
          Math.min(1, (g.ballX - (g.paddleX + PADDLE_W / 2)) / (PADDLE_W / 2))
        );
        const speed = Math.hypot(g.ballVx, g.ballVy) || getBallSpeed(g.level);
        const bounceAngle = hitRatio * (Math.PI / 3); // up to 60 deg
        g.ballVx = Math.sin(bounceAngle) * speed;
        g.ballVy = -Math.max(1.8, Math.cos(bounceAngle) * speed);
        g.ballY = PADDLE_Y - BALL_R - 0.5;
        playRevealSound(false);
      }

      // Brick collisions (one brick per physics substep)
      for (let i = 0; i < g.bricks.length; i++) {
        const b = g.bricks[i];
        const closestX = Math.max(b.x, Math.min(g.ballX, b.x + b.w));
        const closestY = Math.max(b.y, Math.min(g.ballY, b.y + b.h));
        const dx = g.ballX - closestX;
        const dy = g.ballY - closestY;

        if (dx * dx + dy * dy <= BALL_R * BALL_R) {
          const overlapLeft = g.ballX + BALL_R - b.x;
          const overlapRight = b.x + b.w - (g.ballX - BALL_R);
          const overlapTop = g.ballY + BALL_R - b.y;
          const overlapBottom = b.y + b.h - (g.ballY - BALL_R);
          const minOverlapX = Math.min(overlapLeft, overlapRight);
          const minOverlapY = Math.min(overlapTop, overlapBottom);

          if (minOverlapX < minOverlapY) {
            g.ballVx = -g.ballVx;
          } else {
            g.ballVy = -g.ballVy;
          }

          b.hp -= 1;
          const pts = b.hp <= 0 ? (b.maxHp === 2 ? 25 : 10) : 10;
          g.score += pts;
          setScore(g.score);
          if (g.score > bestScoreRef.current) {
            onBestRef.current(g.score);
          }

          if (b.hp <= 0) {
            g.bricks.splice(i, 1);
            playRevealSound(true);
          } else {
            playFlagSound(false);
          }
          break;
        }
      }

      // Check level cleared
      if (g.bricks.length === 0) {
        g.level += 1;
        g.score += 100;
        g.bricks = createBricks();
        g.ballStuck = true;
        g.ballX = g.paddleX + PADDLE_W / 2;
        g.ballY = PADDLE_Y - BALL_R - 1;
        g.ballVx = 0;
        g.ballVy = 0;

        setLevel(g.level);
        setScore(g.score);
        if (g.score > bestScoreRef.current) {
          onBestRef.current(g.score);
        }
        playWinSound();
        return;
      }

      // Bottom miss
      if (g.ballY - BALL_R > CANVAS_SIZE + 4) {
        g.lives -= 1;
        setLives(g.lives);
        if (g.lives <= 0) {
          setStatus('over');
          setEndModalOpen(true);
          playExplosionSound();
        } else {
          g.ballStuck = true;
          g.ballX = g.paddleX + PADDLE_W / 2;
          g.ballY = PADDLE_Y - BALL_R - 1;
          g.ballVx = 0;
          g.ballVy = 0;
          playFlagSound(false);
        }
      }
    };

    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== CANVAS_SIZE * dpr || canvas.height !== CANVAS_SIZE * dpr) {
        canvas.width = CANVAS_SIZE * dpr;
        canvas.height = CANVAS_SIZE * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const palette = getPalette();
      const g = gameRef.current;

      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);

      // Subtle top arena hairline
      ctx.strokeStyle = palette.line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(BRICK_PAD_X, 22);
      ctx.lineTo(CANVAS_SIZE - BRICK_PAD_X, 22);
      ctx.stroke();

      // Bricks
      for (const b of g.bricks) {
        const radius = 3;
        ctx.beginPath();
        ctx.roundRect(b.x, b.y, b.w, b.h, radius);

        if (b.maxHp === 2 && b.hp === 2) {
          ctx.fillStyle = palette.ink;
          ctx.fill();
        } else if (b.maxHp === 2 && b.hp === 1) {
          ctx.fillStyle = palette.subtleBg;
          ctx.fill();
          ctx.strokeStyle = palette.ink;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        } else if (b.row <= 2) {
          ctx.fillStyle = palette.secondary;
          ctx.fill();
        } else {
          ctx.fillStyle = palette.muted;
          ctx.fill();
        }
      }

      // Paddle
      ctx.beginPath();
      ctx.roundRect(g.paddleX, PADDLE_Y, PADDLE_W, PADDLE_H, 5);
      ctx.fillStyle = palette.ink;
      ctx.fill();

      // Ball
      ctx.beginPath();
      ctx.arc(g.ballX, g.ballY, BALL_R, 0, Math.PI * 2);
      ctx.fillStyle = palette.ink;
      ctx.fill();

      // Launch aim tick when ball is sitting on paddle
      if (g.ballStuck && statusRef.current === 'playing') {
        ctx.strokeStyle = palette.lineStrong;
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(g.ballX, g.ballY - BALL_R - 3);
        ctx.lineTo(g.ballX, g.ballY - BALL_R - 22);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    };

    const tick = (now: number) => {
      const frameDelta = Math.min(50, now - lastTime);
      lastTime = now;

      if (statusRef.current === 'playing') {
        accumulator += frameDelta;
        let steps = 0;
        while (accumulator >= FIXED_STEP_MS && steps < 3) {
          stepPhysics();
          accumulator -= FIXED_STEP_MS;
          steps++;
          if (statusRef.current !== 'playing') {
            accumulator = 0;
            break;
          }
        }
      } else {
        accumulator = 0;
      }

      draw();
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  return (
    <div className="w-full max-w-[400px] mx-auto flex flex-col items-center gap-4">
      {!fullscreen && (
        <div className="w-full flex items-center justify-between gap-3">
          {!hideStats ? (
            <div className="flex items-center gap-3">
              <div className="font-mono tabular-nums text-lg font-semibold text-ink-strong">
                {score}
              </div>
              <div className="h-4 w-px bg-line-subtle" aria-hidden="true" />
              <div className="font-mono tabular-nums text-xs font-medium text-ink-subtle">
                {Math.max(score, bestScore)}
              </div>
              <div className="h-4 w-px bg-line-subtle" aria-hidden="true" />
              <div className="font-mono tabular-nums text-xs font-medium text-ink-secondary">
                L{level}
              </div>
              <div className="flex items-center gap-1" aria-label={`${lives} lives left`}>
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className={`w-2 h-2 rounded-full transition-colors ${
                      i < lives ? 'bg-accent' : 'bg-line-strong'
                    }`}
                  />
                ))}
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
                if (status === 'over') resetGame(true, true);
                else if (status === 'idle') handlePrimaryAction();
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
              onClick={() => resetGame(true, false)}
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
          </div>
        </div>
      )}

      <div
        className="relative w-full aspect-square bg-surface border border-line rounded-xl overflow-hidden select-none touch-none cursor-ew-resize"
        onPointerMove={(e) => {
          if (statusRef.current === 'playing') {
            movePaddleToClientX(e.clientX);
          }
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          movePaddleToClientX(e.clientX);
          if (statusRef.current === 'playing' && gameRef.current.ballStuck) {
            launchBall();
          }
        }}
      >
        <canvas ref={canvasRef} className="block w-full h-full" />

        {(status === 'idle' || status === 'paused') && (
          <div
            className="absolute inset-0 bg-surface-glass backdrop-blur-xs flex items-center justify-center cursor-pointer"
            onPointerDown={(e) => {
              e.stopPropagation();
              handlePrimaryAction();
            }}
          >
            <IconButton
              variant="solid"
              size="lg"
              label={status === 'idle' ? 'Start' : 'Resume'}
            >
              <Play className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
          </div>
        )}
      </div>

      {/* Mobile directional buttons + launch */}
      <div className="flex items-center gap-3 sm:hidden">
        <IconButton
          variant="outline"
          size="lg"
          label="Move paddle left"
          onPointerDown={(e) => {
            e.preventDefault();
            gameRef.current.keys.left = true;
          }}
          onPointerUp={() => {
            gameRef.current.keys.left = false;
          }}
          onPointerCancel={() => {
            gameRef.current.keys.left = false;
          }}
          onPointerLeave={() => {
            gameRef.current.keys.left = false;
          }}
          className="touch-none select-none"
        >
          <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
        </IconButton>

        <IconButton
          variant="solid"
          size="lg"
          label="Launch ball"
          onPointerDown={(e) => {
            e.preventDefault();
            handlePrimaryAction();
          }}
          className="touch-none select-none"
        >
          <Play className="h-4 w-4" strokeWidth={1.75} />
        </IconButton>

        <IconButton
          variant="outline"
          size="lg"
          label="Move paddle right"
          onPointerDown={(e) => {
            e.preventDefault();
            gameRef.current.keys.right = true;
          }}
          onPointerUp={() => {
            gameRef.current.keys.right = false;
          }}
          onPointerCancel={() => {
            gameRef.current.keys.right = false;
          }}
          onPointerLeave={() => {
            gameRef.current.keys.right = false;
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
        onRestart={() => resetGame(true, true)}
      />
    </div>
  );
}
