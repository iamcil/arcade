import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Pause, Play, RotateCcw } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playExplosionSound, playRevealSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { GameEndModal } from './GameEndModal';

interface TRexGameProps {
  hideStats: boolean;
  fullscreen: boolean;
  bestScore: number;
  onBestScoreChange: (score: number) => void;
}

interface Obstacle {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'cactus-sm' | 'cactus-lg' | 'cactus-group' | 'ptero';
  wingTick: number;
}

interface GroundDot {
  x: number;
  y: number;
  w: number;
}

interface TRexSession {
  score: number;
  distance: number;
  dinoY: number;
  dinoVy: number;
  obstacles: Obstacle[];
  status: 'idle' | 'playing' | 'paused' | 'over';
}

const CANVAS_W = 600;
const CANVAS_H = 190;
const GROUND_Y = 156;
const DINO_X = 48;
const BASE_SPEED = 6.2;
const FIXED_STEP_MS = 1000 / 60;

export function TRexGame({
  hideStats,
  fullscreen,
  bestScore,
  onBestScoreChange,
}: TRexGameProps) {
  const saved = useRef(loadGameSession<TRexSession>('trex')).current;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'idle' | 'playing' | 'paused' | 'over'>(
    saved?.status === 'playing' ? 'paused' : (saved?.status ?? 'idle')
  );
  const [score, setScore] = useState<number>(saved?.score ?? 0);
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.status === 'over');

  const gameRef = useRef({
    dinoY: saved?.dinoY ?? GROUND_Y - 34,
    dinoVy: saved?.dinoVy ?? 0,
    ducking: false,
    jumpBuffer: 0,
    distance: saved?.distance ?? 0,
    lastScore: saved?.score ?? 0,
    legTick: 0,
    spawnCooldown: 42,
    obstacles: (saved?.obstacles ?? []) as Obstacle[],
    groundDots: Array.from({ length: 24 }, (_, i) => ({
      x: i * 28 + Math.random() * 14,
      y: GROUND_Y + 5 + Math.floor(Math.random() * 12),
      w: 2 + Math.floor(Math.random() * 5),
    })) as GroundDot[],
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
    saveGameSession<TRexSession>('trex', {
      score: g.lastScore,
      distance: g.distance,
      dinoY: g.dinoY,
      dinoVy: g.dinoVy,
      obstacles: g.obstacles,
      status: pauseIfPlaying && curStatus === 'playing' ? 'paused' : curStatus,
    });
  }, []);

  useEffect(() => {
    persistSession(false);
  }, [status, score, persistSession]);

  useEffect(() => {
    return () => persistSession(true);
  }, [persistSession]);

  const resetGame = useCallback((autoPlay = true, jumpImmediately = false) => {
    const g = gameRef.current;
    g.dinoY = GROUND_Y - 34;
    g.dinoVy = jumpImmediately ? -11.4 : 0;
    g.ducking = false;
    g.jumpBuffer = 0;
    g.distance = 0;
    g.lastScore = 0;
    g.legTick = 0;
    g.spawnCooldown = 48;
    g.obstacles = [];
    setScore(0);
    setEndModalOpen(false);
    setStatus(autoPlay ? 'playing' : 'idle');
    if (jumpImmediately) {
      playRevealSound(false);
    }
  }, []);

  const requestJump = useCallback(() => {
    const cur = statusRef.current;
    if (cur === 'idle') {
      resetGame(true, true);
      return;
    }
    if (cur === 'over') {
      resetGame(true, false);
      return;
    }
    if (cur === 'paused') {
      setStatus('playing');
      return;
    }
    gameRef.current.jumpBuffer = 8;
  }, [resetGame]);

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

      if (event.key === ' ' || event.key === 'ArrowUp' || key === 'w') {
        event.preventDefault();
        if (target && target.tagName === 'BUTTON') {
          target.blur();
        }
        requestJump();
      } else if (event.key === 'ArrowDown' || key === 's') {
        event.preventDefault();
        gameRef.current.ducking = true;
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (event.key === 'ArrowDown' || key === 's') {
        gameRef.current.ducking = false;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [requestJump, resetGame]);

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;

    const getPalette = () => {
      const styles = getComputedStyle(document.documentElement);
      return {
        bg: styles.getPropertyValue('--bg-surface').trim() || '#ffffff',
        ink: styles.getPropertyValue('--text-strong').trim() || '#171717',
        subtle: styles.getPropertyValue('--text-subtle').trim() || '#737373',
        line: styles.getPropertyValue('--border-default').trim() || '#e5e5e5',
      };
    };

    const stepPhysics = () => {
      const g = gameRef.current;
      const speed = BASE_SPEED + Math.min(3.0, Math.floor(g.lastScore / 1000) * 0.6);

      g.legTick += 1;
      g.distance += speed * 0.16;

      const nextScore = Math.floor(g.distance);
      if (nextScore !== g.lastScore) {
        const prevThousand = Math.floor(g.lastScore / 1000);
        const nextThousand = Math.floor(nextScore / 1000);
        g.lastScore = nextScore;
        setScore(nextScore);

        if (nextScore > bestScoreRef.current) {
          onBestRef.current(nextScore);
        }
        if (nextThousand > prevThousand) {
          playWinSound();
        }
      }

      const duckingOnGround = g.ducking && g.dinoY >= GROUND_Y - 35;
      const dinoH = duckingOnGround ? 20 : 34;
      const floorY = GROUND_Y - dinoH;

      if (g.jumpBuffer > 0) {
        g.jumpBuffer -= 1;
        if (g.dinoY >= floorY - 2 && !duckingOnGround) {
          g.dinoVy = -11.4;
          g.jumpBuffer = 0;
          playRevealSound(false);
        }
      }

      g.dinoVy += g.ducking ? 1.35 : 0.62;
      g.dinoY += g.dinoVy;
      if (g.dinoY >= floorY) {
        g.dinoY = floorY;
        g.dinoVy = 0;
      }

      for (const dot of g.groundDots) {
        dot.x -= speed;
        if (dot.x < -10) {
          dot.x = CANVAS_W + Math.random() * 24;
        }
      }

      g.spawnCooldown -= 1;
      if (g.spawnCooldown <= 0) {
        const canPtero = nextScore >= 200 && Math.random() < 0.24;
        if (canPtero) {
          const high = Math.random() < 0.55;
          g.obstacles.push({
            x: CANVAS_W + 20,
            y: high ? GROUND_Y - 46 : GROUND_Y - 26,
            w: 26,
            h: 18,
            kind: 'ptero',
            wingTick: 0,
          });
        } else {
          const roll = Math.random();
          if (roll < 0.36) {
            g.obstacles.push({
              x: CANVAS_W + 20,
              y: GROUND_Y - 26,
              w: 16,
              h: 26,
              kind: 'cactus-sm',
              wingTick: 0,
            });
          } else if (roll < 0.72) {
            g.obstacles.push({
              x: CANVAS_W + 20,
              y: GROUND_Y - 36,
              w: 18,
              h: 36,
              kind: 'cactus-lg',
              wingTick: 0,
            });
          } else {
            g.obstacles.push({
              x: CANVAS_W + 20,
              y: GROUND_Y - 28,
              w: 28,
              h: 28,
              kind: 'cactus-group',
              wingTick: 0,
            });
          }
        }
        g.spawnCooldown = 48 + Math.floor(Math.random() * 34);
      }

      const hitbox = {
        x: DINO_X + 5,
        y: g.dinoY + 4,
        w: duckingOnGround ? 26 : 16,
        h: dinoH - 6,
      };

      for (const obs of g.obstacles) {
        obs.x -= speed;
        obs.wingTick += 1;
        if (
          hitbox.x < obs.x + obs.w - 3 &&
          hitbox.x + hitbox.w > obs.x + 3 &&
          hitbox.y < obs.y + obs.h - 2 &&
          hitbox.y + hitbox.h > obs.y + 2
        ) {
          setStatus('over');
          setEndModalOpen(true);
          playExplosionSound();
          break;
        }
      }

      g.obstacles = g.obstacles.filter((obs) => obs.x + obs.w > -20);
    };

    const draw = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = window.devicePixelRatio || 1;
      if (canvas.width !== CANVAS_W * dpr || canvas.height !== CANVAS_H * dpr) {
        canvas.width = CANVAS_W * dpr;
        canvas.height = CANVAS_H * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const palette = getPalette();
      const g = gameRef.current;

      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

      ctx.strokeStyle = palette.line;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, GROUND_Y);
      ctx.lineTo(CANVAS_W, GROUND_Y);
      ctx.stroke();

      ctx.fillStyle = palette.subtle;
      for (const dot of g.groundDots) {
        ctx.fillRect(Math.floor(dot.x), dot.y, dot.w, 1.5);
      }

      const ducking = g.ducking && g.dinoY >= GROUND_Y - 35;
      const dinoH = ducking ? 20 : 34;
      const dy = Math.round(g.dinoY);

      ctx.fillStyle = palette.ink;
      if (ducking) {
        ctx.fillRect(DINO_X, dy + 4, 24, 12);
        ctx.fillRect(DINO_X + 20, dy + 2, 14, 10);
        ctx.fillStyle = palette.bg;
        ctx.fillRect(DINO_X + 26, dy + 4, 2.5, 2.5);
        ctx.fillStyle = palette.ink;
      } else {
        ctx.fillRect(DINO_X + 10, dy, 14, 11);
        ctx.fillRect(DINO_X + 16, dy + 11, 6, 2);
        ctx.fillStyle = palette.bg;
        ctx.fillRect(DINO_X + 14, dy + 3, 2.5, 2.5);
        ctx.fillStyle = palette.ink;
        ctx.fillRect(DINO_X + 4, dy + 10, 14, 16);
        ctx.fillRect(DINO_X, dy + 14, 5, 8);
        ctx.fillRect(DINO_X + 18, dy + 14, 4, 3);
      }

      const legOffset =
        statusRef.current === 'playing' && g.dinoY >= GROUND_Y - dinoH - 1
          ? Math.floor(g.legTick / 6) % 2
          : 0;
      const legY = dy + dinoH - 8;
      if (legOffset === 0) {
        ctx.fillRect(DINO_X + 6, legY, 3, 8);
        ctx.fillRect(DINO_X + 13, legY, 3, 5);
      } else {
        ctx.fillRect(DINO_X + 6, legY, 3, 5);
        ctx.fillRect(DINO_X + 13, legY, 3, 8);
      }

      ctx.fillStyle = palette.ink;
      for (const obs of g.obstacles) {
        const ox = Math.round(obs.x);
        const oy = Math.round(obs.y);
        if (obs.kind === 'ptero') {
          ctx.fillRect(ox + 6, oy + 7, 16, 6);
          ctx.fillRect(ox, oy + 6, 8, 4);
          if (Math.floor(obs.wingTick / 8) % 2 === 0) {
            ctx.fillRect(ox + 10, oy, 6, 8);
          } else {
            ctx.fillRect(ox + 10, oy + 12, 6, 6);
          }
        } else if (obs.kind === 'cactus-group') {
          ctx.fillRect(ox + 2, oy + 4, 6, obs.h - 4);
          ctx.fillRect(ox + 12, oy, 7, obs.h);
          ctx.fillRect(ox + 23, oy + 7, 5, obs.h - 7);
          ctx.fillRect(ox, oy + 10, 10, 3);
          ctx.fillRect(ox + 10, oy + 8, 12, 3);
        } else {
          const trunkW = Math.max(6, Math.floor(obs.w * 0.42));
          const trunkX = ox + Math.floor((obs.w - trunkW) / 2);
          ctx.fillRect(trunkX, oy, trunkW, obs.h);
          ctx.fillRect(ox, oy + 7, 5, 10);
          ctx.fillRect(ox, oy + 14, trunkX - ox + 2, 3);
          ctx.fillRect(ox + obs.w - 5, oy + 5, 5, 10);
          ctx.fillRect(
            trunkX + trunkW - 2,
            oy + 12,
            obs.w - (trunkX - ox + trunkW) + 2,
            3
          );
        }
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
    <div className="w-full max-w-[600px] mx-auto flex flex-col items-center gap-4">
      {!fullscreen && (
        <div className="w-full flex items-center justify-between gap-4">
          {!hideStats ? (
            <div className="flex items-center gap-4">
              <div className="font-mono tabular-nums text-lg font-semibold text-ink-strong">
                {String(score).padStart(5, '0')}
              </div>
              <div className="h-4 w-px bg-line-subtle" aria-hidden="true" />
              <div className="font-mono tabular-nums text-sm text-ink-subtle">
                {String(Math.max(score, bestScore)).padStart(5, '0')}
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
                if (status === 'over') resetGame(true, false);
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
        className="relative w-full bg-surface border border-line rounded-xl overflow-hidden cursor-pointer select-none touch-manipulation"
        onPointerDown={(e) => {
          if (e.button === 0 || e.pointerType !== 'mouse') {
            requestJump();
          }
        }}
      >
        <canvas ref={canvasRef} className="block w-full aspect-[600/190]" />

        {(status === 'idle' || status === 'paused') && (
          <div
            className="absolute inset-0 bg-surface-glass backdrop-blur-xs flex items-center justify-center"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (status === 'idle') resetGame(true, false);
              else setStatus('playing');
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

      <div className="flex items-center gap-3 sm:hidden">
        <IconButton
          variant="outline"
          size="lg"
          label="Duck"
          onPointerDown={(e) => {
            e.preventDefault();
            gameRef.current.ducking = true;
          }}
          onPointerUp={() => {
            gameRef.current.ducking = false;
          }}
          onPointerCancel={() => {
            gameRef.current.ducking = false;
          }}
          onPointerLeave={() => {
            gameRef.current.ducking = false;
          }}
          className="touch-none select-none"
        >
          <ArrowDown className="h-4 w-4" strokeWidth={1.75} />
        </IconButton>
        <IconButton
          variant="solid"
          size="lg"
          label="Jump"
          onPointerDown={(e) => {
            e.preventDefault();
            requestJump();
          }}
          className="touch-none select-none"
        >
          <ArrowUp className="h-4 w-4" strokeWidth={1.75} />
        </IconButton>
      </div>

      <GameEndModal
        open={endModalOpen && status === 'over'}
        outcome="lost"
        title="Game Over"
        metric={String(score)}
        onClose={() => setEndModalOpen(false)}
        onRestart={() => resetGame(true, false)}
      />
    </div>
  );
}
