import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Award,
  Check,
  Compass,
  Flame,
  RotateCcw,
} from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playExplosionSound, playNoteSound, playRevealSound, playWinSound } from '../../lib/sound';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { GameEndModal } from './GameEndModal';

interface AngleGameProps {
  hideStats: boolean;
  fullscreen: boolean;
  bestScore: number;
  onBestScoreChange: (score: number) => void;
}

const MAX_GUESSES = 4;
const HIT_TOLERANCE = 5;

type AnglePhase = 'playing' | 'won' | 'lost';
type ProximityTemp = 'Hit' | 'Boiling' | 'Warm' | 'Cool' | 'Cold';

interface AngleGuess {
  value: number;
  direction: 'higher' | 'lower' | 'hit';
  temp: ProximityTemp;
}

interface AngleRound {
  target: number;
  rotation: number;
}

interface AngleSession {
  round: AngleRound;
  guesses: AngleGuess[];
  streak: number;
  phase: AnglePhase;
}

function createAngleRound(): AngleRound {
  // 4°..356° so rays remain clearly distinct
  const target = 4 + Math.floor(Math.random() * 353);
  const rotation = Math.floor(Math.random() * 360);
  return { target, rotation };
}

function classifyGuess(guess: number, target: number): AngleGuess {
  const diff = Math.abs(guess - target);
  if (diff <= HIT_TOLERANCE) {
    return { value: guess, direction: 'hit', temp: 'Hit' };
  }
  const direction = guess < target ? 'higher' : 'lower';
  const temp: ProximityTemp =
    diff <= 10 ? 'Boiling' : diff <= 25 ? 'Warm' : diff <= 50 ? 'Cool' : 'Cold';
  return { value: guess, direction, temp };
}

function polarPoint(cx: number, cy: number, r: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
}

export function AngleGame({
  hideStats,
  fullscreen,
  bestScore,
  onBestScoreChange,
}: AngleGameProps) {
  const saved = useRef(loadGameSession<AngleSession>('angle')).current;

  const [round, setRound] = useState<AngleRound>(() =>
    saved?.round?.target ? saved.round : createAngleRound()
  );
  const [guesses, setGuesses] = useState<AngleGuess[]>(() => saved?.guesses ?? []);
  const [streak, setStreak] = useState<number>(() => saved?.streak ?? 0);
  const [phase, setPhase] = useState<AnglePhase>(() => saved?.phase ?? 'playing');
  const [inputVal, setInputVal] = useState<string>('90');
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.phase === 'lost');

  const inputRef = useRef<HTMLInputElement>(null);

  const latestRef = useRef<AngleSession>({ round, guesses, streak, phase });
  latestRef.current = { round, guesses, streak, phase };

  useEffect(() => {
    saveGameSession('angle', latestRef.current);
  }, [round, guesses, streak, phase]);

  const startNextRound = useCallback((resetStreak = false) => {
    const nextRound = createAngleRound();
    setRound(nextRound);
    setGuesses([]);
    setPhase('playing');
    setInputVal('90');
    setEndModalOpen(false);
    if (resetStreak) {
      setStreak(0);
    }
    window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 30);
  }, []);

  const submitGuess = useCallback(() => {
    if (phase !== 'playing') return;
    const parsed = Number.parseInt(inputVal, 10);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(359, Math.max(1, parsed));
    setInputVal(String(clamped));

    const evaluated = classifyGuess(clamped, round.target);
    const nextGuesses = [...guesses, evaluated];
    setGuesses(nextGuesses);

    if (evaluated.direction === 'hit') {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      onBestScoreChange(nextStreak);
      setPhase('won');
      playWinSound();
      return;
    }

    if (nextGuesses.length >= MAX_GUESSES) {
      setPhase('lost');
      setEndModalOpen(true);
      playExplosionSound();
      return;
    }

    if (evaluated.temp === 'Boiling') {
      playNoteSound(5);
    } else if (evaluated.temp === 'Warm') {
      playNoteSound(3);
    } else {
      playRevealSound(false);
    }
  }, [guesses, inputVal, onBestScoreChange, phase, round.target, streak]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (endModalOpen) return;
      const target = event.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if (event.key === 'Enter' && phase === 'playing') {
        event.preventDefault();
        submitGuess();
        return;
      }

      if (event.key === ' ' && !inInput && phase !== 'playing') {
        if (target?.tagName === 'BUTTON') target.blur();
        event.preventDefault();
        startNextRound(phase === 'lost');
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [endModalOpen, phase, startNextRound, submitGuess]);

  // SVG geometry
  const cx = 160;
  const cy = 104;
  const rayR = 82;
  const arcR = 30;
  const startDeg = round.rotation;
  const endDeg = round.rotation + round.target;
  const largeArc = round.target > 180 ? 1 : 0;

  const [x1, y1] = polarPoint(cx, cy, rayR, startDeg);
  const [x2, y2] = polarPoint(cx, cy, rayR, endDeg);
  const [ax1, ay1] = polarPoint(cx, cy, arcR, startDeg);
  const [ax2, ay2] = polarPoint(cx, cy, arcR, endDeg);

  const wedgePath = `M ${cx} ${cy} L ${ax1} ${ay1} A ${arcR} ${arcR} 0 ${largeArc} 1 ${ax2} ${ay2} Z`;
  const arcPath = `M ${ax1} ${ay1} A ${arcR} ${arcR} 0 ${largeArc} 1 ${ax2} ${ay2}`;

  const lastGuess = guesses.length > 0 ? guesses[guesses.length - 1] : null;
  const guessArcR = 46;
  const guessLargeArc = lastGuess && lastGuess.value > 180 ? 1 : 0;
  const [gx1, gy1] = polarPoint(cx, cy, guessArcR, startDeg);
  const [gx2, gy2] = polarPoint(
    cx,
    cy,
    guessArcR,
    startDeg + (lastGuess?.value ?? 0)
  );
  const guessArcPath = lastGuess
    ? `M ${gx1} ${gy1} A ${guessArcR} ${guessArcR} 0 ${guessLargeArc} 1 ${gx2} ${gy2}`
    : '';
  const [gRayX, gRayY] = lastGuess
    ? polarPoint(cx, cy, rayR * 0.88, startDeg + lastGuess.value)
    : [cx, cy];

  const sliderNum = Math.min(
    359,
    Math.max(1, Number.parseInt(inputVal, 10) || 90)
  );

  return (
    <div className="w-full max-w-[380px] flex flex-col items-center gap-3.5">
      {!fullscreen && (
        <div className="w-full flex items-center justify-between gap-3">
          {!hideStats ? (
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5 text-ink-strong">
                <Flame className="h-4 w-4 text-ink-subtle" strokeWidth={1.75} />
                <span className="font-mono tabular-nums text-base font-semibold">
                  {streak}
                </span>
              </div>
              <div className="h-4 w-px bg-line-subtle" aria-hidden="true" />
              <div className="flex items-center gap-1.5 text-ink-subtle">
                <Award className="h-4 w-4" strokeWidth={1.75} />
                <span className="font-mono tabular-nums text-base font-semibold">
                  {bestScore}
                </span>
              </div>
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <IconButton
              variant="solid"
              size="lg"
              label="New angle (resets streak if active)"
              onClick={() => startNextRound(phase === 'playing' && guesses.length > 0)}
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
          </div>
        </div>
      )}

      {/* Angle canvas */}
      <div className="relative w-full h-[200px] bg-surface border border-line-strong rounded-xl overflow-hidden flex items-center justify-center select-none">
        <svg viewBox="0 0 320 208" className="w-full h-full block">
          {/* Subtle reference crosshairs */}
          <circle
            cx={cx}
            cy={cy}
            r={rayR}
            fill="none"
            stroke="currentColor"
            className="text-line-subtle"
            strokeWidth="1"
            strokeDasharray="2 4"
          />

          {/* Shaded angle sector */}
          <path
            d={wedgePath}
            style={{ fill: 'var(--bg-subtle)' }}
          />

          {/* Revealed comparison guess arc after round ends */}
          {phase !== 'playing' && lastGuess && (
            <g className="pointer-events-none">
              <line
                x1={cx}
                y1={cy}
                x2={gRayX}
                y2={gRayY}
                stroke="currentColor"
                className="text-ink-faint"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
              <path
                d={guessArcPath}
                fill="none"
                stroke="currentColor"
                className="text-ink-faint"
                strokeWidth="1.5"
                strokeDasharray="3 3"
              />
            </g>
          )}

          {/* Arc marking the target angle */}
          <path
            d={arcPath}
            fill="none"
            stroke="currentColor"
            className="text-ink-strong"
            strokeWidth="2.25"
          />

          {/* Rays */}
          <line
            x1={cx}
            y1={cy}
            x2={x1}
            y2={y1}
            stroke="currentColor"
            className="text-ink-strong"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <line
            x1={cx}
            y1={cy}
            x2={x2}
            y2={y2}
            stroke="currentColor"
            className="text-ink-strong"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* Vertex dot */}
          <circle
            cx={cx}
            cy={cy}
            r={4}
            style={{ fill: 'var(--text-strong)' }}
          />
        </svg>

        <div className="absolute top-2.5 left-3 flex items-center gap-1.5 text-2xs font-mono tabular-nums text-ink-faint">
          <Compass className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span>±{HIT_TOLERANCE}°</span>
        </div>

        {phase !== 'playing' && (
          <div className="absolute top-2.5 right-3 px-2 py-0.5 rounded-md border border-line bg-surface-glass font-mono tabular-nums text-xs font-semibold text-ink-strong">
            {round.target}°
          </div>
        )}
      </div>

      {/* Guess history slots */}
      <div className="w-full rounded-xl border border-line bg-surface divide-y divide-line-subtle overflow-hidden">
        {Array.from({ length: MAX_GUESSES }, (_, idx) => {
          const g = guesses[idx];
          if (!g) {
            return (
              <div
                key={idx}
                className="h-9 px-3.5 flex items-center justify-between text-xs text-ink-dim font-mono tabular-nums"
              >
                <span>#{idx + 1}</span>
                <span>—</span>
              </div>
            );
          }

          const isHit = g.direction === 'hit';
          const isBoiling = g.temp === 'Boiling';

          return (
            <div
              key={idx}
              className={`h-9 px-3.5 flex items-center justify-between text-xs font-mono tabular-nums ${
                isHit ? 'bg-subtle text-ink-strong font-semibold' : 'text-ink-primary'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <span className="text-ink-faint">#{idx + 1}</span>
                <span className="text-sm font-semibold text-ink-strong">
                  {g.value}°
                </span>
              </div>

              <div className="flex items-center gap-2.5">
                <span
                  className={`inline-flex items-center gap-1 ${
                    isHit
                      ? 'text-ink-strong font-semibold'
                      : isBoiling
                        ? 'text-ink-strong font-medium'
                        : 'text-ink-muted'
                  }`}
                >
                  {g.direction === 'higher' && (
                    <ArrowUp className="h-3.5 w-3.5" strokeWidth={2} />
                  )}
                  {g.direction === 'lower' && (
                    <ArrowDown className="h-3.5 w-3.5" strokeWidth={2} />
                  )}
                  {g.direction === 'hit' && (
                    <Check className="h-3.5 w-3.5" strokeWidth={2.25} />
                  )}
                  <span>{g.temp}</span>
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Input / Next Round Bar */}
      {phase === 'playing' ? (
        <div className="w-full flex flex-col gap-2.5">
          <div className="w-full flex items-center gap-2">
            <div className="relative flex-1">
              <input
                ref={inputRef}
                type="number"
                min={1}
                max={359}
                inputMode="numeric"
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value)}
                aria-label="Guess angle in degrees (1 to 359)"
                className="w-full h-9 pl-3.5 pr-8 rounded-lg border border-line bg-surface text-ink-strong font-mono tabular-nums text-sm font-semibold focus:outline-none focus:border-line-focus"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 font-mono text-sm text-ink-subtle pointer-events-none">
                °
              </span>
            </div>

            <Button
              variant="primary"
              size="md"
              className="h-9 rounded-lg px-4"
              onClick={submitGuess}
            >
              Guess
            </Button>
          </div>

          <input
            type="range"
            min={1}
            max={359}
            value={sliderNum}
            onChange={(e) => setInputVal(e.target.value)}
            aria-label="Adjust angle guess"
            className="arcade-slider w-full"
          />
        </div>
      ) : (
        <div className="w-full flex items-center justify-between gap-3 pt-0.5">
          <div className="text-xs text-ink-secondary font-mono tabular-nums">
            {phase === 'won' && lastGuess ? (
              <span>
                Target {round.target}° · Δ {Math.abs(lastGuess.value - round.target)}°
              </span>
            ) : (
              <span>Target {round.target}°</span>
            )}
          </div>

          <Button
            variant="primary"
            size="md"
            className="h-9 rounded-lg px-4"
            onClick={() => startNextRound(phase === 'lost')}
          >
            <span>{phase === 'won' ? 'Next Angle' : 'Play Again'}</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
          </Button>
        </div>
      )}

      <GameEndModal
        open={endModalOpen && phase === 'lost'}
        outcome="lost"
        title="Out of Guesses"
        metric={`Target ${round.target}° · Streak ${streak}`}
        onClose={() => setEndModalOpen(false)}
        onRestart={() => startNextRound(true)}
      />
    </div>
  );
}
