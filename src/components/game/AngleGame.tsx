import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Award,
  Check,
  Compass,
  Flame,
  Move,
  RotateCcw,
} from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playNoteSound, playRevealSound, playWinSound } from '../../lib/sound';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';

interface AngleGameProps {
  hideStats: boolean;
  fullscreen: boolean;
  bestScore: number;
  onBestScoreChange: (score: number) => void;
}

const HIT_TOLERANCE = 5;
const GUESS_BASE_DEG = -90; // 12 o'clock anchor for interactive dial

type AnglePhase = 'playing' | 'won';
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
  // Keep target orientation distinct from the guess dial's 12 o'clock (-90° / 270°) anchor
  let rotation = Math.floor(Math.random() * 360);
  if (Math.abs(((rotation - 270 + 540) % 360) - 180) < 20) {
    rotation = (rotation + 45) % 360;
  }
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
  const [phase, setPhase] = useState<AnglePhase>(() =>
    saved?.phase === 'won' ? 'won' : 'playing'
  );
  const [inputVal, setInputVal] = useState<string>(() => {
    const last = saved?.guesses?.[saved.guesses.length - 1];
    return last ? String(last.value) : '90';
  });
  const [isDragging, setIsDragging] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const dialSvgRef = useRef<SVGSVGElement>(null);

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
    setIsDragging(false);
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

      if (event.key === ' ' && !inInput && phase === 'won') {
        if (target?.tagName === 'BUTTON') target.blur();
        event.preventDefault();
        startNextRound(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [phase, startNextRound, submitGuess]);

  const updateAngleFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      if (phase !== 'playing') return;
      const svg = dialSvgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = clientX - cx;
      const dy = clientY - cy;
      if (Math.hypot(dx, dy) < 4) return;

      // Clockwise degrees starting from 12 o'clock (-90°)
      const rawDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
      const cwFromTop = (rawDeg - GUESS_BASE_DEG + 360) % 360;
      const rounded = Math.round(cwFromTop);
      const clamped = rounded === 0 ? 359 : Math.min(359, Math.max(1, rounded));
      setInputVal(String(clamped));
    },
    [phase]
  );

  const handleDialPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (phase !== 'playing' || e.button === 2) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    updateAngleFromPointer(e.clientX, e.clientY);
  };

  const handleDialPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDragging || phase !== 'playing') return;
    updateAngleFromPointer(e.clientX, e.clientY);
  };

  const handleDialPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!isDragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsDragging(false);
  };

  // Target SVG geometry (viewBox 0 0 180 180)
  const tCx = 90;
  const tCy = 92;
  const tRayR = 66;
  const tArcR = 24;
  const tStartDeg = round.rotation;
  const tEndDeg = round.rotation + round.target;
  const tLargeArc = round.target > 180 ? 1 : 0;

  const [tx1, ty1] = polarPoint(tCx, tCy, tRayR, tStartDeg);
  const [tx2, ty2] = polarPoint(tCx, tCy, tRayR, tEndDeg);
  const [tax1, tay1] = polarPoint(tCx, tCy, tArcR, tStartDeg);
  const [tax2, tay2] = polarPoint(tCx, tCy, tArcR, tEndDeg);

  const tWedgePath = `M ${tCx} ${tCy} L ${tax1} ${tay1} A ${tArcR} ${tArcR} 0 ${tLargeArc} 1 ${tax2} ${tay2} Z`;
  const tArcPath = `M ${tax1} ${tay1} A ${tArcR} ${tArcR} 0 ${tLargeArc} 1 ${tax2} ${tay2}`;

  // Interactive Guess SVG geometry (viewBox 0 0 180 180)
  const guessDeg = Math.min(
    359,
    Math.max(1, Number.parseInt(inputVal, 10) || 90)
  );
  const gCx = 90;
  const gCy = 92;
  const gRayR = 66;
  const gArcR = 24;
  const gStartDeg = GUESS_BASE_DEG;
  const gEndDeg = GUESS_BASE_DEG + guessDeg;
  const gLargeArc = guessDeg > 180 ? 1 : 0;

  const [gx1, gy1] = polarPoint(gCx, gCy, gRayR, gStartDeg);
  const [gx2, gy2] = polarPoint(gCx, gCy, gRayR, gEndDeg);
  const [gax1, gay1] = polarPoint(gCx, gCy, gArcR, gStartDeg);
  const [gax2, gay2] = polarPoint(gCx, gCy, gArcR, gEndDeg);

  const gWedgePath = `M ${gCx} ${gCy} L ${gax1} ${gay1} A ${gArcR} ${gArcR} 0 ${gLargeArc} 1 ${gax2} ${gay2} Z`;
  const gArcPath = `M ${gax1} ${gay1} A ${gArcR} ${gArcR} 0 ${gLargeArc} 1 ${gax2} ${gay2}`;

  // Target comparison overlay when won
  const lastGuess = guesses.length > 0 ? guesses[guesses.length - 1] : null;
  const compArcR = 38;
  const compLargeArc = lastGuess && lastGuess.value > 180 ? 1 : 0;
  const [cx1, cy1] = polarPoint(tCx, tCy, compArcR, tStartDeg);
  const [cx2, cy2] = polarPoint(
    tCx,
    tCy,
    compArcR,
    tStartDeg + (lastGuess?.value ?? 0)
  );
  const compArcPath = lastGuess
    ? `M ${cx1} ${cy1} A ${compArcR} ${compArcR} 0 ${compLargeArc} 1 ${cx2} ${cy2}`
    : '';
  const [cRayX, cRayY] = lastGuess
    ? polarPoint(tCx, tCy, tRayR * 0.88, tStartDeg + lastGuess.value)
    : [tCx, tCy];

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

      {/* Side-by-side Target & Draggable Guess Angle */}
      <div className="w-full grid grid-cols-2 bg-surface border border-line-strong rounded-xl overflow-hidden select-none divide-x divide-line">
        {/* Target Angle */}
        <div className="relative h-[196px] flex items-center justify-center">
          <svg viewBox="0 0 180 180" className="w-full h-full block">
            <circle
              cx={tCx}
              cy={tCy}
              r={tRayR}
              fill="none"
              stroke="currentColor"
              className="text-line-subtle"
              strokeWidth="1"
              strokeDasharray="2 4"
            />

            <path d={tWedgePath} style={{ fill: 'var(--bg-subtle)' }} />

            {phase === 'won' && lastGuess && (
              <g className="pointer-events-none">
                <line
                  x1={tCx}
                  y1={tCy}
                  x2={cRayX}
                  y2={cRayY}
                  stroke="currentColor"
                  className="text-ink-faint"
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                />
                <path
                  d={compArcPath}
                  fill="none"
                  stroke="currentColor"
                  className="text-ink-faint"
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                />
              </g>
            )}

            <path
              d={tArcPath}
              fill="none"
              stroke="currentColor"
              className="text-ink-strong"
              strokeWidth="2.25"
            />

            <line
              x1={tCx}
              y1={tCy}
              x2={tx1}
              y2={ty1}
              stroke="currentColor"
              className="text-ink-strong"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <line
              x1={tCx}
              y1={tCy}
              x2={tx2}
              y2={ty2}
              stroke="currentColor"
              className="text-ink-strong"
              strokeWidth="2.5"
              strokeLinecap="round"
            />

            <circle
              cx={tCx}
              cy={tCy}
              r={3.5}
              style={{ fill: 'var(--text-strong)' }}
            />
          </svg>

          <div className="absolute top-2 left-2.5 flex items-center gap-1 text-2xs font-mono tabular-nums text-ink-faint pointer-events-none">
            <Compass className="h-3 w-3" strokeWidth={1.75} />
            <span>Target · ±{HIT_TOLERANCE}°</span>
          </div>

          {phase === 'won' && (
            <div className="absolute bottom-2 right-2.5 px-1.5 py-0.5 rounded-md border border-line bg-surface-glass font-mono tabular-nums text-xs font-semibold text-ink-strong pointer-events-none">
              {round.target}°
            </div>
          )}
        </div>

        {/* Interactive Draggable Guess Angle */}
        <div className="relative h-[196px] flex items-center justify-center bg-faint">
          <svg
            ref={dialSvgRef}
            viewBox="0 0 180 180"
            onPointerDown={handleDialPointerDown}
            onPointerMove={handleDialPointerMove}
            onPointerUp={handleDialPointerUp}
            onPointerCancel={handleDialPointerUp}
            aria-label="Drag to adjust your angle guess"
            className={`w-full h-full block touch-none ${
              phase === 'playing'
                ? isDragging
                  ? 'cursor-grabbing'
                  : 'cursor-grab'
                : 'cursor-default'
            }`}
          >
            <circle
              cx={gCx}
              cy={gCy}
              r={gRayR}
              fill="none"
              stroke="currentColor"
              className="text-line"
              strokeWidth="1.25"
              strokeDasharray="2 4"
            />

            <path d={gWedgePath} style={{ fill: 'var(--bg-subtle)' }} />

            <path
              d={gArcPath}
              fill="none"
              stroke="currentColor"
              className="text-ink-strong"
              strokeWidth="2"
            />

            {/* Fixed 12 o'clock reference ray */}
            <line
              x1={gCx}
              y1={gCy}
              x2={gx1}
              y2={gy1}
              stroke="currentColor"
              className="text-ink-subtle"
              strokeWidth="2"
              strokeLinecap="round"
            />

            {/* Draggable movable ray */}
            <line
              x1={gCx}
              y1={gCy}
              x2={gx2}
              y2={gy2}
              stroke="currentColor"
              className="text-ink-strong"
              strokeWidth="2.5"
              strokeLinecap="round"
            />

            {/* Vertex dot */}
            <circle
              cx={gCx}
              cy={gCy}
              r={3.5}
              style={{ fill: 'var(--text-strong)' }}
            />

            {/* Draggable knob handle */}
            <circle
              cx={gx2}
              cy={gy2}
              r={isDragging ? 7.5 : 6.5}
              style={{
                fill: isDragging ? 'var(--accent-bg)' : 'var(--bg-surface)',
                stroke: 'var(--text-strong)',
              }}
              strokeWidth="2"
            />
          </svg>

          <div className="absolute top-2 left-2.5 flex items-center gap-1 text-2xs font-mono text-ink-faint pointer-events-none">
            <Move className="h-3 w-3" strokeWidth={1.75} />
            <span>Drag</span>
          </div>

          <div className="absolute bottom-2 right-2.5 px-1.5 py-0.5 rounded-md border border-line bg-surface-glass font-mono tabular-nums text-xs font-semibold text-ink-strong pointer-events-none">
            {guessDeg}°
          </div>
        </div>
      </div>

      {/* Latest guess feedback (no guess limit) */}
      <div className="w-full rounded-xl border border-line bg-surface px-3.5 h-10 flex items-center justify-between text-xs font-mono tabular-nums">
        {lastGuess ? (
          <>
            <div className="flex items-center gap-2">
              <span className="text-ink-faint">
                #{guesses.length}
              </span>
              <span className="text-sm font-semibold text-ink-strong">
                {lastGuess.value}°
              </span>
            </div>

            <div
              className={`inline-flex items-center gap-1 ${
                lastGuess.direction === 'hit' || lastGuess.temp === 'Boiling'
                  ? 'text-ink-strong font-semibold'
                  : 'text-ink-muted'
              }`}
            >
              {lastGuess.direction === 'higher' && (
                <ArrowUp className="h-3.5 w-3.5" strokeWidth={2} />
              )}
              {lastGuess.direction === 'lower' && (
                <ArrowDown className="h-3.5 w-3.5" strokeWidth={2} />
              )}
              {lastGuess.direction === 'hit' && (
                <Check className="h-3.5 w-3.5" strokeWidth={2.25} />
              )}
              <span>
                {lastGuess.direction === 'hit'
                  ? 'Hit'
                  : `${lastGuess.direction === 'higher' ? 'Higher' : 'Lower'} · ${lastGuess.temp}`}
              </span>
            </div>
          </>
        ) : (
          <span className="text-ink-faint w-full text-center">
            Drag the right dial or type degrees, then guess
          </span>
        )}
      </div>

      {/* Input / Next Round Bar */}
      {phase === 'playing' ? (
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
      ) : (
        <div className="w-full flex items-center justify-between gap-3 pt-0.5">
          <div className="text-xs text-ink-secondary font-mono tabular-nums">
            {lastGuess ? (
              <span>
                Target {round.target}° · Δ {Math.abs(lastGuess.value - round.target)}° · {guesses.length}{' '}
                {guesses.length === 1 ? 'try' : 'tries'}
              </span>
            ) : (
              <span>Target {round.target}°</span>
            )}
          </div>

          <Button
            variant="primary"
            size="md"
            className="h-9 rounded-lg px-4"
            onClick={() => startNextRound(false)}
          >
            <span>Next Angle</span>
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} />
          </Button>
        </div>
      )}
    </div>
  );
}
