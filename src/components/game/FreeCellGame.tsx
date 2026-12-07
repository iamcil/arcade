import { useCallback, useEffect, useRef, useState } from 'react';
import { FastForward, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import {
  canMoveToFoundation,
  formatRank,
  isRedSuit,
  SUIT_SYMBOLS,
  type SolitaireCard,
  type Suit,
} from '../../lib/solitaire';
import { playFlagSound, playRevealSound, playWinSound } from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { GameEndModal } from './GameEndModal';
import { formatTimeShort } from './MinesweeperGame';

interface FreeCellGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

interface FreeCellState {
  freeCells: Array<SolitaireCard | null>; // 4 slots
  foundations: [SolitaireCard[], SolitaireCard[], SolitaireCard[], SolitaireCard[]];
  tableau: SolitaireCard[][]; // 8 columns
  moves: number;
}

interface FreeCellSession {
  state: FreeCellState;
  elapsedMs: number;
  paused: boolean;
}

type Selection =
  | { source: 'freecell'; index: number }
  | { source: 'foundation'; index: number }
  | { source: 'tableau'; col: number; cardIndex: number };

const FOUNDATION_HINTS = ['♠', '♥', '♣', '♦'];

function createRawFreeCellDeal(customDeck?: SolitaireCard[]): FreeCellState {
  const suits: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];
  let deck: SolitaireCard[];
  if (customDeck) {
    deck = customDeck.map((c) => ({ ...c, faceUp: true }));
  } else {
    deck = [];
    for (const suit of suits) {
      for (let rank = 1; rank <= 13; rank++) {
        deck.push({
          id: `${suit}-${rank}`,
          suit,
          rank,
          faceUp: true,
        });
      }
    }
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
  }

  const tableau: SolitaireCard[][] = Array.from({ length: 8 }, () => []);
  deck.forEach((card, idx) => {
    tableau[idx % 8].push(card);
  });

  return {
    freeCells: [null, null, null, null],
    foundations: [[], [], [], []],
    tableau,
    moves: 0,
  };
}

const FC_SUIT_INDEX: Record<Suit, number> = {
  spades: 0,
  hearts: 1,
  clubs: 2,
  diamonds: 3,
};

function encodeFcCard(c: SolitaireCard): number {
  return (FC_SUIT_INDEX[c.suit] << 4) | c.rank;
}

function fcSuit(code: number): number {
  return code >> 4;
}

function fcRank(code: number): number {
  return code & 15;
}

function fcRed(code: number): boolean {
  const s = code >> 4;
  return s === 1 || s === 3;
}

interface CompactFreeCell {
  f: [number, number, number, number];
  fc: number[]; // length 4, 0 = empty
  cols: number[][]; // 8 columns
  steps: number;
}

function cloneCompactFreeCell(s: CompactFreeCell): CompactFreeCell {
  return {
    f: [s.f[0], s.f[1], s.f[2], s.f[3]],
    fc: s.fc.slice(),
    cols: s.cols.map((c) => c.slice()),
    steps: s.steps,
  };
}

function isSafeFcHome(code: number, f: [number, number, number, number]): boolean {
  const s = fcSuit(code);
  const r = fcRank(code);
  if (f[s] !== r - 1) return false;
  if (r <= 2) return true;
  if (fcRed(code)) return f[0] >= r - 1 && f[2] >= r - 1;
  return f[1] >= r - 1 && f[3] >= r - 1;
}

function simplifyFreeCell(s: CompactFreeCell): void {
  let moved = true;
  while (moved) {
    moved = false;
    for (let i = 0; i < 4; i++) {
      const code = s.fc[i];
      if (code !== 0 && isSafeFcHome(code, s.f)) {
        s.fc[i] = 0;
        s.f[fcSuit(code)] += 1;
        moved = true;
      }
    }
    for (let c = 0; c < 8; c++) {
      const col = s.cols[c];
      if (col.length === 0) continue;
      const top = col[col.length - 1];
      if (isSafeFcHome(top, s.f)) {
        col.pop();
        s.f[fcSuit(top)] += 1;
        moved = true;
      }
    }
  }
}

function hashCompactFreeCell(s: CompactFreeCell): string {
  const fcSorted = s.fc.slice().sort((a, b) => a - b).join(',');
  const colsSorted = s.cols.map((c) => c.join(',')).sort().join(';');
  return `${s.f.join(',')}|${fcSorted}|${colsSorted}`;
}

function scoreCompactFreeCell(s: CompactFreeCell): number {
  const fTotal = s.f[0] + s.f[1] + s.f[2] + s.f[3];
  const emptyFree = s.fc.filter((c) => c === 0).length;
  let emptyCols = 0;
  let orderedPairs = 0;
  for (let c = 0; c < 8; c++) {
    const col = s.cols[c];
    if (col.length === 0) {
      emptyCols++;
      continue;
    }
    for (let i = 0; i < col.length - 1; i++) {
      if (fcRed(col[i]) !== fcRed(col[i + 1]) && fcRank(col[i]) === fcRank(col[i + 1]) + 1) {
        orderedPairs++;
      }
    }
  }
  return fTotal * 50 + orderedPairs * 8 + emptyCols * 15 + emptyFree * 8 - s.steps;
}

export function isFreeCellDealWinnable(initial: FreeCellState, maxNodes = 4000): boolean {
  const start: CompactFreeCell = {
    f: [
      initial.foundations[0].length,
      initial.foundations[1].length,
      initial.foundations[2].length,
      initial.foundations[3].length,
    ],
    fc: initial.freeCells.map((c) => (c ? encodeFcCard(c) : 0)),
    cols: initial.tableau.map((col) => col.map(encodeFcCard)),
    steps: 0,
  };

  simplifyFreeCell(start);

  const isDone = (s: CompactFreeCell): boolean => {
    if (s.f[0] + s.f[1] + s.f[2] + s.f[3] === 52) return true;
    return s.cols.every((col) => {
      for (let i = 0; i < col.length - 1; i++) {
        if (fcRank(col[i]) <= fcRank(col[i + 1])) return false;
      }
      return true;
    });
  };

  if (isDone(start)) return true;

  const heap: Array<{ state: CompactFreeCell; score: number }> = [
    { state: start, score: scoreCompactFreeCell(start) },
  ];
  const push = (item: { state: CompactFreeCell; score: number }) => {
    heap.push(item);
    let idx = heap.length - 1;
    while (idx > 0) {
      const p = (idx - 1) >> 1;
      if (heap[p].score >= heap[idx].score) break;
      [heap[p], heap[idx]] = [heap[idx], heap[p]];
      idx = p;
    }
  };
  const pop = (): CompactFreeCell | undefined => {
    if (heap.length === 0) return undefined;
    const top = heap[0].state;
    const last = heap.pop()!;
    if (heap.length > 0) {
      heap[0] = last;
      let idx = 0;
      const n = heap.length;
      while (true) {
        let best = idx;
        const l = idx * 2 + 1;
        const r = l + 1;
        if (l < n && heap[l].score > heap[best].score) best = l;
        if (r < n && heap[r].score > heap[best].score) best = r;
        if (best === idx) break;
        [heap[idx], heap[best]] = [heap[best], heap[idx]];
        idx = best;
      }
    }
    return top;
  };

  const visited = new Set<string>([hashCompactFreeCell(start)]);
  let expanded = 0;

  const enqueue = (next: CompactFreeCell): boolean => {
    simplifyFreeCell(next);
    if (isDone(next)) return true;
    const h = hashCompactFreeCell(next);
    if (!visited.has(h)) {
      visited.add(h);
      push({ state: next, score: scoreCompactFreeCell(next) });
    }
    return false;
  };

  while (heap.length > 0 && expanded < maxNodes) {
    const cur = pop()!;
    expanded++;

    const emptyFree = cur.fc.filter((c) => c === 0).length;
    const emptyCols = cur.cols.filter((c) => c.length === 0).length;
    const firstEmptyFree = cur.fc.indexOf(0);
    const firstEmptyCol = cur.cols.findIndex((c) => c.length === 0);

    // 1. FreeCell -> Foundation or Tableau
    for (let i = 0; i < 4; i++) {
      const code = cur.fc[i];
      if (code === 0) continue;
      const s = fcSuit(code);
      const r = fcRank(code);
      if (cur.f[s] === r - 1) {
        const next = cloneCompactFreeCell(cur);
        next.fc[i] = 0;
        next.f[s] += 1;
        next.steps += 1;
        if (enqueue(next)) return true;
      }
      for (let dst = 0; dst < 8; dst++) {
        const dstCol = cur.cols[dst];
        if (dstCol.length === 0) {
          if (dst !== firstEmptyCol) continue;
        } else {
          const top = dstCol[dstCol.length - 1];
          if (fcRed(top) === fcRed(code) || fcRank(top) !== r + 1) continue;
        }
        const next = cloneCompactFreeCell(cur);
        next.fc[i] = 0;
        next.cols[dst].push(code);
        next.steps += 1;
        if (enqueue(next)) return true;
      }
    }

    // 2. Tableau -> Foundation, Tableau, or FreeCell
    for (let src = 0; src < 8; src++) {
      const srcCol = cur.cols[src];
      if (srcCol.length === 0) continue;
      const top = srcCol[srcCol.length - 1];

      // To Foundation
      if (cur.f[fcSuit(top)] === fcRank(top) - 1) {
        const next = cloneCompactFreeCell(cur);
        next.cols[src].pop();
        next.f[fcSuit(top)] += 1;
        next.steps += 1;
        if (enqueue(next)) return true;
      }

      // Find maximal ordered run at tail of srcCol
      let runStart = srcCol.length - 1;
      while (
        runStart > 0 &&
        fcRed(srcCol[runStart - 1]) !== fcRed(srcCol[runStart]) &&
        fcRank(srcCol[runStart - 1]) === fcRank(srcCol[runStart]) + 1
      ) {
        runStart--;
      }

      // Move ordered sub-run (or single card) to another column
      for (let idx = runStart; idx < srcCol.length; idx++) {
        const len = srcCol.length - idx;
        const moving = srcCol[idx];
        for (let dst = 0; dst < 8; dst++) {
          if (dst === src) continue;
          const dstCol = cur.cols[dst];
          const targetEmpty = dstCol.length === 0;
          if (targetEmpty) {
            if (dst !== firstEmptyCol || idx === 0) continue;
          } else {
            const dstTop = dstCol[dstCol.length - 1];
            if (fcRed(dstTop) === fcRed(moving) || fcRank(dstTop) !== fcRank(moving) + 1) {
              continue;
            }
          }
          const usableEmpty = Math.max(0, targetEmpty ? emptyCols - 1 : emptyCols);
          const limit = (1 + emptyFree) * Math.pow(2, usableEmpty);
          if (len > limit) continue;

          const next = cloneCompactFreeCell(cur);
          const slice = next.cols[src].splice(idx);
          next.cols[dst].push(...slice);
          next.steps += 1;
          if (enqueue(next)) return true;
        }
      }

      // Top card to first empty FreeCell
      if (firstEmptyFree !== -1) {
        const next = cloneCompactFreeCell(cur);
        next.fc[firstEmptyFree] = next.cols[src].pop()!;
        next.steps += 1;
        if (enqueue(next)) return true;
      }
    }
  }

  return false;
}

function buildGuaranteedWinnableFreeCellFallback(): FreeCellState {
  const suits: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];
  const deck: SolitaireCard[] = [];
  for (let rank = 13; rank >= 1; rank--) {
    for (const suit of suits) {
      deck.push({
        id: `${suit}-${rank}`,
        suit,
        rank,
        faceUp: true,
      });
    }
  }
  return createRawFreeCellDeal(deck);
}

function dealFreeCell(): FreeCellState {
  for (let attempt = 0; attempt < 25; attempt++) {
    const deal = createRawFreeCellDeal();
    if (isFreeCellDealWinnable(deal)) {
      return deal;
    }
  }
  return buildGuaranteedWinnableFreeCellFallback();
}

function cloneFreeCell(s: FreeCellState): FreeCellState {
  return {
    freeCells: s.freeCells.map((c) => (c ? { ...c } : null)),
    foundations: [
      s.foundations[0].map((c) => ({ ...c })),
      s.foundations[1].map((c) => ({ ...c })),
      s.foundations[2].map((c) => ({ ...c })),
      s.foundations[3].map((c) => ({ ...c })),
    ],
    tableau: s.tableau.map((col) => col.map((c) => ({ ...c }))),
    moves: s.moves,
  };
}

function isFreeCellWon(s: FreeCellState): boolean {
  return s.foundations.every((pile) => pile.length === 13);
}

function isOrderedRun(cards: SolitaireCard[]): boolean {
  for (let i = 0; i < cards.length - 1; i++) {
    if (
      isRedSuit(cards[i].suit) === isRedSuit(cards[i + 1].suit) ||
      cards[i].rank !== cards[i + 1].rank + 1
    ) {
      return false;
    }
  }
  return true;
}

function maxSupermoveCount(s: FreeCellState, targetEmptyCol: boolean): number {
  const emptyFree = s.freeCells.filter((c) => c === null).length;
  const emptyCols = s.tableau.filter((col) => col.length === 0).length;
  const usableEmptyCols = Math.max(0, targetEmptyCol ? emptyCols - 1 : emptyCols);
  return (1 + emptyFree) * Math.pow(2, usableEmptyCols);
}

function canAutoFinish(s: FreeCellState): boolean {
  if (isFreeCellWon(s)) return false;
  return s.tableau.every((col) => {
    for (let i = 0; i < col.length - 1; i++) {
      if (col[i].rank <= col[i + 1].rank) return false;
    }
    return true;
  });
}

function stepAutoFinish(s: FreeCellState): FreeCellState | null {
  for (let i = 0; i < 4; i++) {
    const card = s.freeCells[i];
    if (!card) continue;
    for (let fIdx = 0; fIdx < 4; fIdx++) {
      if (canMoveToFoundation(card, s.foundations[fIdx])) {
        const next = cloneFreeCell(s);
        next.freeCells[i] = null;
        next.foundations[fIdx].push(card);
        next.moves += 1;
        return next;
      }
    }
  }

  for (let colIdx = 0; colIdx < 8; colIdx++) {
    const col = s.tableau[colIdx];
    if (col.length === 0) continue;
    const top = col[col.length - 1];
    for (let fIdx = 0; fIdx < 4; fIdx++) {
      if (canMoveToFoundation(top, s.foundations[fIdx])) {
        const next = cloneFreeCell(s);
        const moved = next.tableau[colIdx].pop()!;
        next.foundations[fIdx].push(moved);
        next.moves += 1;
        return next;
      }
    }
  }
  return null;
}

export function FreeCellGame({ hideStats, fullscreen }: FreeCellGameProps) {
  const saved = useRef(loadGameSession<FreeCellSession>('freecell')).current;

  const [state, setState] = useState<FreeCellState>(() =>
    saved?.state?.tableau?.length === 8 ? saved.state : dealFreeCell()
  );
  const [selection, setSelection] = useState<Selection | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number>(saved?.elapsedMs ?? 0);
  const [paused, setPaused] = useState<boolean>(
    saved && !isFreeCellWon(saved.state) && saved.elapsedMs > 0 ? true : false
  );
  const [autoCompleting, setAutoCompleting] = useState(false);

  const won = isFreeCellWon(state);
  const [endModalOpen, setEndModalOpen] = useState<boolean>(won);

  const latestRef = useRef({ state, elapsedMs, paused, won });
  latestRef.current = { state, elapsedMs, paused, won };

  useEffect(() => {
    saveGameSession<FreeCellSession>('freecell', {
      state,
      elapsedMs,
      paused,
    });
  }, [state, elapsedMs, paused]);

  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveGameSession<FreeCellSession>('freecell', {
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
      const next = stepAutoFinish(state);
      if (next) {
        setState(next);
        playRevealSound(false);
        if (isFreeCellWon(next)) {
          setAutoCompleting(false);
          setEndModalOpen(true);
          playWinSound();
        }
      } else {
        setAutoCompleting(false);
      }
    }, 75);
    return () => window.clearTimeout(timer);
  }, [autoCompleting, paused, state, won]);

  const commit = useCallback((nextState: FreeCellState) => {
    setState(nextState);
    setSelection(null);
    if (isFreeCellWon(nextState)) {
      setEndModalOpen(true);
      playWinSound();
    }
  }, []);

  const resetGame = useCallback(() => {
    setState(dealFreeCell());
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

  const getSelectedCards = (sel: Selection | null): SolitaireCard[] => {
    if (!sel) return [];
    if (sel.source === 'freecell') {
      const c = state.freeCells[sel.index];
      return c ? [c] : [];
    }
    if (sel.source === 'foundation') {
      const pile = state.foundations[sel.index];
      const top = pile[pile.length - 1];
      return top ? [top] : [];
    }
    return state.tableau[sel.col].slice(sel.cardIndex);
  };

  const removeSelectedFrom = (next: FreeCellState, sel: Selection): SolitaireCard[] => {
    if (sel.source === 'freecell') {
      const c = next.freeCells[sel.index];
      next.freeCells[sel.index] = null;
      return c ? [c] : [];
    }
    if (sel.source === 'foundation') {
      const c = next.foundations[sel.index].pop();
      return c ? [c] : [];
    }
    return next.tableau[sel.col].splice(sel.cardIndex);
  };

  const tryMoveToFreeCell = (cellIdx: number): boolean => {
    if (!selection) return false;
    if (state.freeCells[cellIdx] !== null) return false;
    const cards = getSelectedCards(selection);
    if (cards.length !== 1) return false;

    const next = cloneFreeCell(state);
    const [moved] = removeSelectedFrom(next, selection);
    next.freeCells[cellIdx] = moved;
    next.moves += 1;
    playRevealSound(false);
    commit(next);
    return true;
  };

  const tryMoveToFoundation = (fIdx: number): boolean => {
    if (!selection) return false;
    const cards = getSelectedCards(selection);
    if (cards.length !== 1) return false;
    if (!canMoveToFoundation(cards[0], state.foundations[fIdx])) return false;

    const next = cloneFreeCell(state);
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
    if (cards.length === 0 || !isOrderedRun(cards)) return false;

    const targetCol = state.tableau[colIdx];
    const limit = maxSupermoveCount(state, targetCol.length === 0);
    if (cards.length > limit) return false;

    if (targetCol.length > 0) {
      const top = targetCol[targetCol.length - 1];
      if (
        isRedSuit(cards[0].suit) === isRedSuit(top.suit) ||
        cards[0].rank !== top.rank - 1
      ) {
        return false;
      }
    }

    const next = cloneFreeCell(state);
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
        key={card.id}
        className={`animate-card-enter w-full h-full rounded-md sm:rounded-lg border bg-surface flex flex-col justify-between p-1 sm:p-1.5 select-none transition-transform duration-150 ${
          isSelected
            ? 'border-line-focus ring-2 ring-line-focus -translate-y-1.5'
            : 'border-line-strong hover:-translate-y-0.5'
        }`}
      >
        <div
          className={`flex items-center justify-between leading-none font-mono tabular-nums text-[10px] sm:text-xs font-bold ${
            red ? 'text-danger-icon' : 'text-ink-strong'
          }`}
        >
          <span>{formatRank(card.rank)}</span>
          <span>{SUIT_SYMBOLS[card.suit]}</span>
        </div>

        {!compactTop && (
          <div
            className={`text-center text-sm sm:text-lg leading-none ${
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

  const autoReady = canAutoFinish(state);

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
        {/* Top row: 4 Free Cells + 4 Foundations */}
        <div className="grid grid-cols-8 gap-1 sm:gap-2">
          {state.freeCells.map((card, cIdx) => {
            const isSelected =
              selection?.source === 'freecell' && selection.index === cIdx;
            return (
              <button
                key={`fc-${cIdx}`}
                type="button"
                onClick={() => {
                  if (paused) return;
                  if (!card) {
                    tryMoveToFreeCell(cIdx);
                    return;
                  }
                  if (selection && isSelected) {
                    setSelection(null);
                  } else {
                    setSelection({ source: 'freecell', index: cIdx });
                  }
                }}
                aria-label={`Free cell ${cIdx + 1}`}
                className="aspect-[5/7] rounded-md sm:rounded-lg border border-dashed border-line-strong bg-faint hover:border-ink-subtle flex items-center justify-center cursor-pointer transition-colors"
              >
                {card ? (
                  renderCardFace(card, isSelected)
                ) : (
                  <span className="w-2 h-2 rounded-full bg-line-strong" />
                )}
              </button>
            );
          })}

          {state.foundations.map((pile, fIdx) => {
            const top = pile[pile.length - 1];
            const isSelected =
              selection?.source === 'foundation' && selection.index === fIdx;
            return (
              <button
                key={`fn-${fIdx}`}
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
                aria-label={`Foundation ${fIdx + 1}`}
                className="aspect-[5/7] rounded-md sm:rounded-lg border border-line bg-faint hover:border-line-strong flex items-center justify-center cursor-pointer transition-colors"
              >
                {top ? (
                  renderCardFace(top, isSelected)
                ) : (
                  <span className="text-sm sm:text-lg text-ink-dim">
                    {FOUNDATION_HINTS[fIdx]}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* 8 Tableau Columns */}
        <div className="grid grid-cols-8 gap-1 sm:gap-2 min-h-[290px] sm:min-h-[340px]">
          {state.tableau.map((col, colIdx) => {
            const stepPx = col.length > 9 ? 16 : 21;
            const colHeight = col.length > 0 ? (col.length - 1) * stepPx + 104 : 96;

            return (
              <div
                key={`col-${colIdx}`}
                className="relative"
                style={{ minHeight: `${colHeight}px` }}
              >
                {col.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (!paused) tryMoveToTableau(colIdx);
                    }}
                    aria-label={`Empty column ${colIdx + 1}`}
                    className="w-full aspect-[5/7] rounded-md sm:rounded-lg border border-dashed border-line bg-faint hover:border-line-strong cursor-pointer transition-colors"
                  />
                ) : (
                  col.map((card, cardIdx) => {
                    const isTop = cardIdx === col.length - 1;
                    const isSelected =
                      selection?.source === 'tableau' &&
                      selection.col === colIdx &&
                      cardIdx >= selection.cardIndex;
                    const selectableRun = isOrderedRun(col.slice(cardIdx));

                    return (
                      <button
                        key={card.id}
                        type="button"
                        style={{ top: `${cardIdx * stepPx}px` }}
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
                            if (tryMoveToTableau(colIdx)) return;
                          }
                          if (selectableRun) {
                            setSelection({ source: 'tableau', col: colIdx, cardIndex: cardIdx });
                          }
                        }}
                        className={`absolute left-0 right-0 aspect-[5/7] ${
                          selectableRun || selection ? 'cursor-pointer' : 'cursor-default'
                        }`}
                      >
                        {renderCardFace(card, isSelected, !isTop)}
                      </button>
                    );
                  })
                )}
              </div>
            );
          })}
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
        metric={`${state.moves} · ${formatTimeShort(elapsedMs)}`}
        onClose={() => setEndModalOpen(false)}
        onRestart={resetGame}
      />
    </div>
  );
}
