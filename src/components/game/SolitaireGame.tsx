import { useCallback, useEffect, useRef, useState } from 'react';
import { FastForward, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import {
  canAutoComplete,
  canMoveToFoundation,
  canMoveToTableau,
  cloneSolitaire,
  dealSolitaire,
  formatRank,
  isRedSuit,
  isSolitaireWon,
  stepAutoComplete,
  SUIT_SYMBOLS,
  type SolitaireCard,
  type SolitaireState,
} from '../../lib/solitaire';
import { playFlagSound, playRevealSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { GameEndModal } from './GameEndModal';
import { formatTimeShort } from './MinesweeperGame';

interface SolitaireGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

interface SolitaireSession {
  state: SolitaireState;
  elapsedMs: number;
  paused: boolean;
}

type Selection =
  | { source: 'waste' }
  | { source: 'foundation'; index: number }
  | { source: 'tableau'; col: number; cardIndex: number };

const FOUNDATION_HINTS = ['♠', '♥', '♣', '♦'];

export function SolitaireGame({ hideStats, fullscreen }: SolitaireGameProps) {
  const saved = useRef(loadGameSession<SolitaireSession>('solitaire')).current;

  const [state, setState] = useState<SolitaireState>(() =>
    saved?.state?.tableau?.length === 7 ? saved.state : dealSolitaire()
  );
  const [selection, setSelection] = useState<Selection | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number>(saved?.elapsedMs ?? 0);
  const [paused, setPaused] = useState<boolean>(
    saved && !isSolitaireWon(saved.state) && saved.elapsedMs > 0 ? true : false
  );
  const [autoCompleting, setAutoCompleting] = useState(false);

  const won = isSolitaireWon(state);
  const [endModalOpen, setEndModalOpen] = useState<boolean>(won);

  const latestRef = useRef({ state, elapsedMs, paused, won });
  latestRef.current = { state, elapsedMs, paused, won };

  useEffect(() => {
    saveGameSession<SolitaireSession>('solitaire', {
      state,
      elapsedMs,
      paused,
    });
  }, [state, elapsedMs, paused]);

  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveGameSession<SolitaireSession>('solitaire', {
        state: cur.state,
        elapsedMs: cur.elapsedMs,
        paused: !cur.won && cur.elapsedMs > 0 ? true : cur.paused,
      });
    };
  }, []);

  useEffect(() => {
    if (won || paused) return;
    const timer = window.setInterval(() => {
      setElapsedMs((t) => t + 1000);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [won, paused]);

  useEffect(() => {
    if (!autoCompleting || paused || won) {
      if (won && autoCompleting) setAutoCompleting(false);
      return;
    }
    const timer = window.setTimeout(() => {
      const next = stepAutoComplete(state);
      if (next) {
        setState(next);
        playRevealSound(false);
        if (isSolitaireWon(next)) {
          setAutoCompleting(false);
          setEndModalOpen(true);
          playWinSound();
        }
      } else {
        setAutoCompleting(false);
      }
    }, 80);
    return () => window.clearTimeout(timer);
  }, [autoCompleting, paused, state, won]);

  const commit = useCallback((nextState: SolitaireState) => {
    setState(nextState);
    setSelection(null);
    if (isSolitaireWon(nextState)) {
      setEndModalOpen(true);
      playWinSound();
    }
  }, []);

  const resetGame = useCallback(() => {
    setState(dealSolitaire());
    setSelection(null);
    setElapsedMs(0);
    setPaused(false);
    setAutoCompleting(false);
    setEndModalOpen(false);
  }, []);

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
        if (!won) {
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
          resetGame();
          return;
        }
      }

      if (paused) return;

      if (event.key.toLowerCase() === 'r') {
        event.preventDefault();
        resetGame();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [endModalOpen, paused, resetGame, won]);

  const handleStockClick = () => {
    if (paused || won) return;
    const next = cloneSolitaire(state);
    if (next.stock.length > 0) {
      const card = next.stock.pop()!;
      card.faceUp = true;
      next.waste.push(card);
      next.moves += 1;
      playRevealSound(false);
      commit(next);
    } else if (next.waste.length > 0) {
      next.stock = next.waste.reverse().map((c) => ({ ...c, faceUp: false }));
      next.waste = [];
      next.moves += 1;
      playFlagSound(false);
      commit(next);
    }
  };

  const getSelectedCards = (sel: Selection | null): SolitaireCard[] => {
    if (!sel) return [];
    if (sel.source === 'waste') {
      const top = state.waste[state.waste.length - 1];
      return top ? [top] : [];
    }
    if (sel.source === 'foundation') {
      const pile = state.foundations[sel.index];
      const top = pile[pile.length - 1];
      return top ? [top] : [];
    }
    return state.tableau[sel.col].slice(sel.cardIndex);
  };

  const removeSelectedFrom = (next: SolitaireState, sel: Selection): SolitaireCard[] => {
    if (sel.source === 'waste') {
      const c = next.waste.pop();
      return c ? [c] : [];
    }
    if (sel.source === 'foundation') {
      const c = next.foundations[sel.index].pop();
      return c ? [c] : [];
    }
    const removed = next.tableau[sel.col].splice(sel.cardIndex);
    const col = next.tableau[sel.col];
    if (col.length > 0 && !col[col.length - 1].faceUp) {
      col[col.length - 1].faceUp = true;
    }
    return removed;
  };

  const tryMoveToFoundation = (fIdx: number): boolean => {
    if (!selection) return false;
    const cards = getSelectedCards(selection);
    if (cards.length !== 1) return false;
    const card = cards[0];
    if (!canMoveToFoundation(card, state.foundations[fIdx])) return false;

    const next = cloneSolitaire(state);
    const [moved] = removeSelectedFrom(next, selection);
    next.foundations[fIdx].push(moved);
    next.moves += 1;
    playFlagSound(true);
    commit(next);
    return true;
  };

  const tryMoveToTableau = (colIdx: number): boolean => {
    if (!selection) return false;
    if (selection.source === 'tableau' && selection.col === colIdx) return false;
    const cards = getSelectedCards(selection);
    if (cards.length === 0) return false;

    if (!canMoveToTableau(cards[0], state.tableau[colIdx])) return false;

    const next = cloneSolitaire(state);
    const moved = removeSelectedFrom(next, selection);
    next.tableau[colIdx].push(...moved);
    next.moves += 1;
    playRevealSound(false);
    commit(next);
    return true;
  };

  const renderCardFace = (
    card: SolitaireCard,
    isSelected: boolean,
    compactTop = false
  ) => {
    const red = isRedSuit(card.suit);
    return (
      <div
        key={`${card.id}-${card.faceUp ? 'up' : 'dn'}`}
        className={`animate-card-enter w-full h-full rounded-md sm:rounded-lg border bg-surface flex flex-col justify-between p-1 sm:p-1.5 select-none transition-transform duration-150 ${
          isSelected
            ? 'border-line-focus ring-2 ring-line-focus -translate-y-1.5'
            : 'border-line-strong hover:-translate-y-0.5'
        }`}
      >
        <div
          className={`flex items-center justify-between leading-none font-mono tabular-nums text-[10px] sm:text-sm font-bold ${
            red ? 'text-danger-icon' : 'text-ink-strong'
          }`}
        >
          <span>{formatRank(card.rank)}</span>
          <span>{SUIT_SYMBOLS[card.suit]}</span>
        </div>

        {!compactTop && (
          <div
            className={`text-center text-sm sm:text-xl leading-none ${
              red ? 'text-danger-icon' : 'text-ink-strong'
            }`}
          >
            {SUIT_SYMBOLS[card.suit]}
          </div>
        )}

        <div
          className={`flex items-center justify-end leading-none font-mono tabular-nums text-[10px] sm:text-xs ${
            red ? 'text-danger-icon' : 'text-ink-strong'
          }`}
        >
          <span className="rotate-180 inline-block">
            {formatRank(card.rank)}
          </span>
        </div>
      </div>
    );
  };

  const topWaste = state.waste[state.waste.length - 1] ?? null;
  const autoReady = canAutoComplete(state);

  return (
    <div className="w-full max-w-2xl mx-auto flex flex-col items-center gap-4">
      {!fullscreen && (
        <div className="w-full flex items-center justify-between gap-4">
          {!hideStats ? (
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5 text-ink-strong">
                <Timer className="h-4 w-4 text-ink-subtle" strokeWidth={1.75} />
                <span className="font-mono tabular-nums text-sm font-semibold">
                  {formatTimeShort(elapsedMs)}
                </span>
              </div>
              <div className="h-4 w-px bg-line-subtle" aria-hidden="true" />
              <span className="font-mono tabular-nums text-sm text-ink-subtle">
                {state.moves}
              </span>
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            {autoReady && !autoCompleting && (
              <IconButton
                variant="solid"
                size="md"
                label="Auto complete"
                onClick={() => setAutoCompleting(true)}
              >
                <FastForward className="h-4 w-4" strokeWidth={1.75} />
              </IconButton>
            )}

            <IconButton
              variant="outline"
              size="md"
              label={paused ? 'Resume' : 'Pause'}
              disabled={won}
              onClick={() => setPaused((p) => !p)}
            >
              {paused ? (
                <Play className="h-4 w-4" strokeWidth={1.75} />
              ) : (
                <Pause className="h-4 w-4" strokeWidth={1.75} />
              )}
            </IconButton>

            <IconButton
              variant="solid"
              size="md"
              label="New deal"
              onClick={resetGame}
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
          </div>
        </div>
      )}

      <div className="relative w-full space-y-3 sm:space-y-4 select-none">
        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          <button
            type="button"
            onClick={handleStockClick}
            aria-label="Stock pile"
            className="aspect-[5/7] rounded-md sm:rounded-lg border border-line-strong bg-subtle hover:bg-hover-strong flex items-center justify-center cursor-pointer transition-colors"
          >
            {state.stock.length > 0 ? (
              <div className="w-[78%] h-[82%] rounded sm:rounded-md border border-line bg-surface flex items-center justify-center font-mono tabular-nums text-[10px] sm:text-xs text-ink-subtle">
                {state.stock.length}
              </div>
            ) : (
              <RotateCcw className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-ink-subtle" strokeWidth={1.75} />
            )}
          </button>

          <div className="aspect-[5/7] relative">
            {!topWaste ? (
              <div className="w-full h-full rounded-md sm:rounded-lg border border-dashed border-line bg-faint" />
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (paused) return;
                  if (selection?.source === 'waste') setSelection(null);
                  else setSelection({ source: 'waste' });
                }}
                className="w-full h-full cursor-pointer"
              >
                {renderCardFace(topWaste, selection?.source === 'waste')}
              </button>
            )}
          </div>

          <div />

          {state.foundations.map((pile, fIdx) => {
            const top = pile[pile.length - 1];
            const isSelected =
              selection?.source === 'foundation' && selection.index === fIdx;
            return (
              <button
                key={fIdx}
                type="button"
                onClick={() => {
                  if (paused) return;
                  if (selection && tryMoveToFoundation(fIdx)) return;
                  if (top) {
                    setSelection(
                      isSelected ? null : { source: 'foundation', index: fIdx }
                    );
                  }
                }}
                className="aspect-[5/7] rounded-md sm:rounded-lg border border-line bg-faint hover:border-line-strong flex items-center justify-center cursor-pointer transition-colors"
              >
                {top ? (
                  renderCardFace(top, isSelected)
                ) : (
                  <span className="text-sm sm:text-base text-ink-dim">
                    {FOUNDATION_HINTS[fIdx]}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-2 items-start min-h-[240px] sm:min-h-[320px]">
          {state.tableau.map((col, colIdx) => (
            <div key={colIdx} className="relative">
              {col.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    if (!paused && selection) tryMoveToTableau(colIdx);
                  }}
                  aria-label={`Empty column ${colIdx + 1}`}
                  className="w-full aspect-[5/7] rounded-md sm:rounded-lg border border-dashed border-line bg-faint hover:border-line-strong cursor-pointer transition-colors"
                />
              ) : (
                <div className="relative" style={{ paddingBottom: `${(col.length - 1) * 18}px` }}>
                  {col.map((card, cardIdx) => {
                    const isLast = cardIdx === col.length - 1;
                    const isSelected =
                      selection?.source === 'tableau' &&
                      selection.col === colIdx &&
                      cardIdx >= selection.cardIndex;

                    return (
                      <div
                        key={card.id}
                        style={{ top: `${cardIdx * 18}px` }}
                        className={
                          cardIdx === 0
                            ? 'relative w-full aspect-[5/7]'
                            : 'absolute inset-x-0 aspect-[5/7]'
                        }
                      >
                        {card.faceUp ? (
                          <button
                            type="button"
                            onClick={() => {
                              if (paused) return;
                              if (selection) {
                                if (
                                  selection.source === 'tableau' &&
                                  selection.col === colIdx &&
                                  selection.cardIndex === cardIdx
                                ) {
                                  setSelection(null);
                                  return;
                                }
                                if (isLast && tryMoveToTableau(colIdx)) return;
                              }
                              setSelection({ source: 'tableau', col: colIdx, cardIndex: cardIdx });
                            }}
                            className="w-full h-full cursor-pointer"
                          >
                            {renderCardFace(card, isSelected, !isLast)}
                          </button>
                        ) : (
                          <div className="w-full h-full rounded-md sm:rounded-lg border border-line-strong bg-subtle transition-all duration-150" />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>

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

      <GameEndModal
        open={endModalOpen && won}
        outcome="won"
        title="Cleared"
        metric={formatTimeShort(elapsedMs)}
        onClose={() => setEndModalOpen(false)}
        onRestart={resetGame}
      />
    </div>
  );
}
