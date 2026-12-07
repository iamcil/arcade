import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Anchor,
  Award,
  Bell,
  Compass,
  Crown,
  Diamond,
  Feather,
  Flame,
  Footprints,
  Gem,
  Heart,
  Hourglass,
  Key,
  Leaf,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Sun,
  Timer,
  Zap,
} from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playFlagSound, playRevealSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { SelectDropdown, type SelectOption } from '../ui/SelectDropdown';
import { GameEndModal } from './GameEndModal';
import { formatTimeShort } from './MinesweeperGame';

interface PairsGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

type PairsLayout = '4x4' | '6x4' | '6x6';

const CARD_ICONS = [
  Anchor,
  Award,
  Bell,
  Compass,
  Crown,
  Diamond,
  Feather,
  Flame,
  Gem,
  Heart,
  Hourglass,
  Key,
  Leaf,
  Moon,
  Shield,
  Sparkles,
  Sun,
  Zap,
];

interface PairsSession {
  layout: PairsLayout;
  deck: number[];
  matched: boolean[];
  moves: number;
  elapsedMs: number;
  won: boolean;
  paused: boolean;
}

function createShuffledDeck(layout: PairsLayout): {
  deck: number[];
  matched: boolean[];
} {
  const pairCount = layout === '4x4' ? 8 : layout === '6x4' ? 12 : 18;
  const deck: number[] = [];
  for (let i = 0; i < pairCount; i++) {
    deck.push(i, i);
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return { deck, matched: Array(deck.length).fill(false) };
}

export function PairsGame({ hideStats, fullscreen }: PairsGameProps) {
  const saved = useRef(loadGameSession<PairsSession>('pairs')).current;

  const initialLayout: PairsLayout =
    saved?.layout === '4x4' || saved?.layout === '6x4' || saved?.layout === '6x6'
      ? saved.layout
      : '4x4';
  const expectedLen =
    initialLayout === '4x4' ? 16 : initialLayout === '6x4' ? 24 : 36;
  const initialDeal = useRef(
    saved?.deck?.length === expectedLen && saved?.matched?.length === expectedLen
      ? { deck: saved.deck, matched: saved.matched }
      : createShuffledDeck(initialLayout)
  ).current;

  const [layout, setLayout] = useState<PairsLayout>(initialLayout);
  const [deck, setDeck] = useState<number[]>(initialDeal.deck);
  const [matched, setMatched] = useState<boolean[]>(initialDeal.matched);
  const [flipped, setFlipped] = useState<number[]>([]);
  const [moves, setMoves] = useState<number>(saved?.moves ?? 0);
  const [elapsedMs, setElapsedMs] = useState<number>(saved?.elapsedMs ?? 0);
  const [won, setWon] = useState<boolean>(saved?.won ?? false);
  const [paused, setPaused] = useState<boolean>(
    saved && !saved.won && saved.moves > 0 ? true : false
  );
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.won ?? false);

  const mismatchTimerRef = useRef<number | null>(null);
  const latestRef = useRef<PairsSession>({
    layout,
    deck,
    matched,
    moves,
    elapsedMs,
    won,
    paused,
  });
  latestRef.current = { layout, deck, matched, moves, elapsedMs, won, paused };

  const clearMismatchTimer = useCallback(() => {
    if (mismatchTimerRef.current !== null) {
      window.clearTimeout(mismatchTimerRef.current);
      mismatchTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    saveGameSession('pairs', latestRef.current);
  }, [layout, deck, matched, moves, elapsedMs, won, paused]);

  useEffect(() => {
    return () => {
      clearMismatchTimer();
      const cur = latestRef.current;
      saveGameSession('pairs', {
        ...cur,
        paused: !cur.won && cur.moves > 0 ? true : cur.paused,
      });
    };
  }, [clearMismatchTimer]);

  useEffect(() => {
    if (won || paused || moves === 0) return;
    const interval = window.setInterval(() => {
      setElapsedMs((prev) => prev + 1000);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [won, paused, moves]);

  const startNewGame = useCallback(
    (nextLayout: PairsLayout) => {
      clearMismatchTimer();
      const deal = createShuffledDeck(nextLayout);
      setLayout(nextLayout);
      setDeck(deal.deck);
      setMatched(deal.matched);
      setFlipped([]);
      setMoves(0);
      setElapsedMs(0);
      setWon(false);
      setPaused(false);
      setEndModalOpen(false);
    },
    [clearMismatchTimer]
  );

  const handleCardClick = useCallback(
    (idx: number) => {
      if (won || paused || matched[idx]) return;

      // If 2 cards are currently mismatched-shown, snap them shut and open this one immediately
      if (flipped.length === 2) {
        clearMismatchTimer();
        setFlipped([idx]);
        playRevealSound(false);
        return;
      }

      if (flipped.includes(idx)) return;

      if (flipped.length === 0) {
        setFlipped([idx]);
        playRevealSound(false);
        return;
      }

      const first = flipped[0];
      const nextMoves = moves + 1;
      setMoves(nextMoves);

      if (deck[first] === deck[idx]) {
        const nextMatched = [...matched];
        nextMatched[first] = true;
        nextMatched[idx] = true;
        setMatched(nextMatched);
        setFlipped([]);

        if (nextMatched.every(Boolean)) {
          setWon(true);
          setEndModalOpen(true);
          playWinSound();
        } else {
          playFlagSound(true);
        }
      } else {
        setFlipped([first, idx]);
        playRevealSound(false);
        mismatchTimerRef.current = window.setTimeout(() => {
          setFlipped([]);
          mismatchTimerRef.current = null;
        }, 650);
      }
    },
    [clearMismatchTimer, deck, flipped, matched, moves, paused, won]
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
          startNewGame(layout);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [endModalOpen, layout, moves, paused, startNewGame, won]);

  const layoutOptions: SelectOption<PairsLayout>[] = [
    { value: '4x4', label: '4×4' },
    { value: '6x4', label: '6×4' },
    { value: '6x6', label: '6×6' },
  ];

  return (
    <div
      className={`w-full ${
        layout === '6x6'
          ? 'max-w-[440px]'
          : layout === '6x4'
            ? 'max-w-[460px]'
            : 'max-w-[360px]'
      } flex flex-col items-center gap-4`}
    >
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
            <SelectDropdown
              value={layout}
              options={layoutOptions}
              onChange={startNewGame}
              ariaLabel="Select Pairs grid size"
              className="w-24"
            />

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
              label="New deal"
              onClick={() => startNewGame(layout)}
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
          </div>
        </div>
      )}

      <div
        className={`relative w-full grid gap-2 select-none ${
          layout === '6x6'
            ? 'grid-cols-6'
            : layout === '6x4'
              ? 'grid-cols-4 sm:grid-cols-6'
              : 'grid-cols-4'
        }`}
      >
        {deck.map((symbolIdx, idx) => {
          const isMatched = matched[idx];
          const isFlipped = flipped.includes(idx);
          const isFaceUp = isMatched || isFlipped;
          const Icon = CARD_ICONS[symbolIdx % CARD_ICONS.length];

          return (
            <button
              key={idx}
              type="button"
              onClick={() => handleCardClick(idx)}
              aria-label={`Card ${idx + 1}${isFaceUp ? ' face up' : ' face down'}`}
              className={`aspect-square rounded-lg border flex items-center justify-center transition-all duration-150 ${
                isMatched
                  ? 'bg-subtle border-line-subtle text-ink-faint cursor-default'
                  : isFlipped
                    ? 'animate-card-enter bg-accent text-accent-fg border-transparent cursor-default'
                    : 'bg-surface border-line-strong hover:bg-hover hover:-translate-y-0.5 cursor-pointer'
              }`}
            >
              {isFaceUp ? (
                <Icon
                  className={
                    layout === '6x6'
                      ? 'w-5 h-5 sm:w-6 sm:h-6'
                      : 'w-6 h-6 sm:w-7 sm:h-7'
                  }
                  strokeWidth={1.75}
                />
              ) : (
                <span className="w-2 h-2 rounded-full bg-line-strong" />
              )}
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
        onRestart={() => startNewGame(layout)}
      />
    </div>
  );
}
