import { useCallback, useEffect, useRef, useState } from 'react';
import { Award, Layers, Pause, Play, RotateCcw } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playExplosionSound, playNoteSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { GameEndModal } from './GameEndModal';

interface SequenceMemoryGameProps {
  hideStats: boolean;
  fullscreen: boolean;
  bestScore: number;
  onBestScoreChange: (score: number) => void;
}

type Phase = 'idle' | 'showing' | 'input' | 'lost';

interface SequenceSession {
  sequence: number[];
  level: number;
  phase: Phase;
  paused: boolean;
}

function randomTile(): number {
  return Math.floor(Math.random() * 9);
}

export function SequenceMemoryGame({
  hideStats,
  fullscreen,
  bestScore,
  onBestScoreChange,
}: SequenceMemoryGameProps) {
  const saved = useRef(loadGameSession<SequenceSession>('sequence-memory')).current;

  const [sequence, setSequence] = useState<number[]>(() =>
    saved?.sequence?.length ? saved.sequence : []
  );
  const [level, setLevel] = useState<number>(saved?.level ?? 0);
  const [phase, setPhase] = useState<Phase>(() =>
    saved?.phase === 'lost' ? 'lost' : saved?.sequence?.length ? 'showing' : 'idle'
  );
  const [paused, setPaused] = useState<boolean>(
    saved && (saved.phase === 'showing' || saved.phase === 'input') ? true : false
  );
  const [activeTile, setActiveTile] = useState<number | null>(null);
  const [errorTile, setErrorTile] = useState<number | null>(null);
  const [inputIndex, setInputIndex] = useState<number>(0);
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.phase === 'lost');

  const timersRef = useRef<number[]>([]);
  const latestRef = useRef<SequenceSession>({
    sequence,
    level,
    phase,
    paused,
  });
  latestRef.current = { sequence, level, phase, paused };

  const clearPlaybackTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  useEffect(() => {
    saveGameSession('sequence-memory', latestRef.current);
  }, [sequence, level, phase, paused]);

  useEffect(() => {
    return () => {
      clearPlaybackTimers();
      const cur = latestRef.current;
      saveGameSession('sequence-memory', {
        ...cur,
        paused: cur.phase === 'showing' || cur.phase === 'input' ? true : cur.paused,
      });
    };
  }, [clearPlaybackTimers]);

  // Playback loop whenever entering 'showing' and not paused
  useEffect(() => {
    clearPlaybackTimers();
    setActiveTile(null);
    if (phase !== 'showing' || paused || sequence.length === 0) return;

    const onMs = Math.max(220, 400 - sequence.length * 10);
    const gapMs = 150;
    const stepMs = onMs + gapMs;
    const initialDelay = 260;

    sequence.forEach((tileIdx, i) => {
      const showAt = initialDelay + i * stepMs;
      const hideAt = showAt + onMs;

      timersRef.current.push(
        window.setTimeout(() => {
          setActiveTile(tileIdx);
          playNoteSound(tileIdx);
        }, showAt)
      );

      timersRef.current.push(
        window.setTimeout(() => {
          setActiveTile(null);
        }, hideAt)
      );
    });

    timersRef.current.push(
      window.setTimeout(() => {
        setInputIndex(0);
        setPhase('input');
      }, initialDelay + sequence.length * stepMs + 40)
    );

    return () => clearPlaybackTimers();
  }, [clearPlaybackTimers, paused, phase, sequence]);

  const startNewRun = useCallback(() => {
    clearPlaybackTimers();
    const first = [randomTile()];
    setSequence(first);
    setLevel(1);
    setInputIndex(0);
    setErrorTile(null);
    setActiveTile(null);
    setPaused(false);
    setEndModalOpen(false);
    setPhase('showing');
  }, [clearPlaybackTimers]);

  const handleTilePress = useCallback(
    (idx: number) => {
      if (paused) return;
      if (phase === 'idle') {
        startNewRun();
        return;
      }
      if (phase !== 'input') return;

      const expected = sequence[inputIndex];
      if (idx === expected) {
        playNoteSound(idx);
        setActiveTile(idx);
        const flashTimer = window.setTimeout(() => setActiveTile(null), 160);
        timersRef.current.push(flashTimer);

        if (inputIndex + 1 >= sequence.length) {
          const completedLevel = level;
          onBestScoreChange(completedLevel);
          playWinSound();
          const nextSeq = [...sequence, randomTile()];
          setPhase('showing');
          setLevel(completedLevel + 1);
          setInputIndex(0);
          setSequence(nextSeq);
        } else {
          setInputIndex((i) => i + 1);
        }
      } else {
        setErrorTile(idx);
        setPhase('lost');
        setEndModalOpen(true);
        playExplosionSound();
      }
    },
    [inputIndex, level, onBestScoreChange, paused, phase, sequence, startNewRun]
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
        if (phase === 'showing' || phase === 'input') {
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
        if (phase === 'idle' || phase === 'lost') {
          event.preventDefault();
          startNewRun();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [endModalOpen, paused, phase, startNewRun]);

  const completedScore = Math.max(0, level - (phase === 'lost' ? 1 : 0));

  return (
    <div className="w-full max-w-[340px] flex flex-col items-center gap-4">
      {!fullscreen && (
        <div className="w-full flex items-center justify-between gap-3">
          {!hideStats ? (
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5 text-ink-strong">
                <Layers className="h-4 w-4 text-ink-subtle" strokeWidth={1.75} />
                <span className="font-mono tabular-nums text-base font-semibold">
                  {level}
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
            {(phase === 'showing' || phase === 'input') && (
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
              label={phase === 'idle' ? 'Start' : 'Restart'}
              onClick={startNewRun}
            >
              {phase === 'idle' ? (
                <Play className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
              )}
            </IconButton>
          </div>
        </div>
      )}

      <div className="relative w-full aspect-square bg-subtle border border-line rounded-xl p-3 grid grid-cols-3 grid-rows-3 gap-2.5 select-none">
        {Array.from({ length: 9 }, (_, idx) => {
          const isLit = activeTile === idx;
          const isErr = errorTile === idx;
          return (
            <button
              key={idx}
              type="button"
              disabled={phase === 'showing'}
              onPointerDown={(e) => {
                e.preventDefault();
                if (phase !== 'showing') {
                  handleTilePress(idx);
                }
              }}
              aria-label={`Tile ${idx + 1}`}
              className={`rounded-lg border transition-all duration-100 touch-manipulation select-none ${
                isErr
                  ? 'bg-danger border-danger-line scale-95'
                  : isLit
                    ? 'bg-accent border-transparent scale-[0.97]'
                    : 'bg-surface border-line hover:border-line-strong active:scale-95'
              } ${phase === 'showing' ? 'cursor-default' : 'cursor-pointer'}`}
            />
          );
        })}

        {phase === 'idle' && (
          <div className="absolute inset-0 bg-surface-glass/60 backdrop-blur-[1px] rounded-xl flex items-center justify-center z-10">
            <IconButton
              variant="solid"
              size="lg"
              label="Start sequence"
              onClick={startNewRun}
            >
              <Play className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
          </div>
        )}

        {paused && (phase === 'showing' || phase === 'input') && (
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
        open={endModalOpen && phase === 'lost'}
        outcome="lost"
        title="Game Over"
        metric={`Level ${completedScore}`}
        onClose={() => setEndModalOpen(false)}
        onRestart={startNewRun}
      />
    </div>
  );
}
