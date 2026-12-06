import { useCallback, useEffect, useRef, useState } from 'react';
import { Award, Play, RotateCcw, Zap } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playExplosionSound, playNoteSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';

interface ReflexGameProps {
  hideStats: boolean;
  fullscreen: boolean;
  bestMs: number;
  onBestMsChange: (ms: number) => void;
}

type ReflexPhase = 'idle' | 'waiting' | 'ready' | 'early' | 'result';

interface ReflexSession {
  history: number[];
  lastMs: number | null;
}

export function ReflexGame({
  hideStats,
  fullscreen,
  bestMs,
  onBestMsChange,
}: ReflexGameProps) {
  const saved = useRef(loadGameSession<ReflexSession>('reflex')).current;

  const [phase, setPhase] = useState<ReflexPhase>('idle');
  const [lastMs, setLastMs] = useState<number | null>(saved?.lastMs ?? null);
  const [history, setHistory] = useState<number[]>(() => saved?.history ?? []);

  const timerRef = useRef<number | null>(null);
  const readyAtRef = useRef<number>(0);

  const clearWaitTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    saveGameSession<ReflexSession>('reflex', { history, lastMs });
  }, [history, lastMs]);

  useEffect(() => {
    return () => clearWaitTimer();
  }, [clearWaitTimer]);

  const startWaiting = useCallback(() => {
    clearWaitTimer();
    setPhase('waiting');
    const delay = 1300 + Math.floor(Math.random() * 2500);
    timerRef.current = window.setTimeout(() => {
      readyAtRef.current = performance.now();
      setPhase('ready');
      playNoteSound(5);
    }, delay);
  }, [clearWaitTimer]);

  const handlePadTrigger = useCallback(() => {
    if (phase === 'idle' || phase === 'early' || phase === 'result') {
      startWaiting();
      return;
    }

    if (phase === 'waiting') {
      clearWaitTimer();
      setPhase('early');
      playExplosionSound();
      return;
    }

    if (phase === 'ready') {
      const elapsed = Math.max(1, Math.round(performance.now() - readyAtRef.current));
      setLastMs(elapsed);
      setHistory((prev) => [elapsed, ...prev].slice(0, 5));
      setPhase('result');
      onBestMsChange(elapsed);
      playWinSound();
    }
  }, [clearWaitTimer, onBestMsChange, phase, startWaiting]);

  const handleReset = useCallback(() => {
    clearWaitTimer();
    setPhase('idle');
    setLastMs(null);
    setHistory([]);
  }, [clearWaitTimer]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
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
        if (phase === 'waiting' || phase === 'ready') {
          event.preventDefault();
          clearWaitTimer();
          setPhase('idle');
        }
        return;
      }

      if (event.key === ' ') {
        if (target?.tagName === 'BUTTON') target.blur();
        event.preventDefault();
        if (!event.repeat) {
          handlePadTrigger();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [clearWaitTimer, handlePadTrigger, phase]);

  const avgMs =
    history.length > 0
      ? Math.round(history.reduce((sum, v) => sum + v, 0) / history.length)
      : null;

  return (
    <div className="w-full max-w-[380px] flex flex-col items-center gap-4">
      {!fullscreen && (
        <div className="w-full flex items-center justify-between gap-3">
          {!hideStats ? (
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5 text-ink-strong">
                <Award className="h-4 w-4 text-ink-subtle" strokeWidth={1.75} />
                <span className="font-mono tabular-nums text-base font-semibold">
                  {bestMs > 0 ? `${bestMs} ms` : '—'}
                </span>
              </div>
              {avgMs !== null && (
                <>
                  <div className="h-4 w-px bg-line-subtle" aria-hidden="true" />
                  <span className="font-mono tabular-nums text-xs text-ink-subtle">
                    avg {avgMs} ms
                  </span>
                </>
              )}
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <IconButton
              variant="outline"
              size="lg"
              label="Start test"
              onClick={startWaiting}
            >
              <Play className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
            <IconButton
              variant="solid"
              size="lg"
              label="Reset history"
              onClick={handleReset}
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
          </div>
        </div>
      )}

      <button
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          handlePadTrigger();
        }}
        className={`w-full h-[260px] sm:h-[290px] rounded-xl border flex flex-col items-center justify-center gap-3 p-6 select-none touch-manipulation transition-colors duration-75 cursor-pointer ${
          phase === 'ready'
            ? 'bg-accent text-accent-fg border-transparent'
            : phase === 'early'
              ? 'bg-danger text-danger-ink border-danger-line'
              : phase === 'waiting'
                ? 'bg-subtle text-ink-secondary border-line-strong'
                : 'bg-surface text-ink-strong border-line-strong hover:bg-hover'
        }`}
      >
        <Zap
          className={`h-7 w-7 ${
            phase === 'ready'
              ? 'text-accent-fg'
              : phase === 'early'
                ? 'text-danger-icon'
                : 'text-ink-subtle'
          }`}
          strokeWidth={1.75}
        />

        {phase === 'idle' && (
          <div className="text-center space-y-1">
            <div className="font-display text-lg font-bold">Ready</div>
            <div className="text-xs text-ink-subtle">Click or press Space</div>
          </div>
        )}

        {phase === 'waiting' && (
          <div className="text-center space-y-1">
            <div className="font-display text-lg font-bold">Wait…</div>
            <div className="text-xs text-ink-subtle">Click when lit</div>
          </div>
        )}

        {phase === 'ready' && (
          <div className="text-center space-y-1">
            <div className="font-display text-2xl font-bold tracking-tight">
              NOW
            </div>
          </div>
        )}

        {phase === 'early' && (
          <div className="text-center space-y-1">
            <div className="font-display text-lg font-bold">Too Soon</div>
            <div className="text-xs text-danger-muted">Click to retry</div>
          </div>
        )}

        {phase === 'result' && lastMs !== null && (
          <div className="text-center space-y-1">
            <div className="font-mono tabular-nums text-4xl font-bold tracking-tight">
              {lastMs} ms
            </div>
            <div className="text-xs text-ink-subtle">Click to go again</div>
          </div>
        )}
      </button>

      {!hideStats && history.length > 0 && (
        <div className="flex items-center justify-center gap-2 flex-wrap">
          {history.map((ms, idx) => (
            <span
              key={idx}
              className="px-2 py-0.5 rounded-md bg-subtle border border-line-subtle font-mono tabular-nums text-xs text-ink-secondary"
            >
              {ms}ms
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
