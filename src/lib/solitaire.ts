export type Suit = 'spades' | 'hearts' | 'clubs' | 'diamonds';

export interface SolitaireCard {
  id: string;
  suit: Suit;
  rank: number; // 1 (Ace) .. 13 (King)
  faceUp: boolean;
}

export interface SolitaireState {
  stock: SolitaireCard[];
  waste: SolitaireCard[];
  foundations: [SolitaireCard[], SolitaireCard[], SolitaireCard[], SolitaireCard[]];
  tableau: SolitaireCard[][];
  moves: number;
}

export const SUIT_SYMBOLS: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  clubs: '♣',
  diamonds: '♦',
};

export function isRedSuit(suit: Suit): boolean {
  return suit === 'hearts' || suit === 'diamonds';
}

export function formatRank(rank: number): string {
  switch (rank) {
    case 1:
      return 'A';
    case 11:
      return 'J';
    case 12:
      return 'Q';
    case 13:
      return 'K';
    default:
      return String(rank);
  }
}

export function cloneSolitaire(s: SolitaireState): SolitaireState {
  return {
    stock: s.stock.map((c) => ({ ...c })),
    waste: s.waste.map((c) => ({ ...c })),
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

function createRawSolitaireDeal(shuffledDeck?: SolitaireCard[]): SolitaireState {
  const suits: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];
  let deck: SolitaireCard[];

  if (shuffledDeck) {
    deck = shuffledDeck.map((c) => ({ ...c, faceUp: false }));
  } else {
    deck = [];
    for (const suit of suits) {
      for (let rank = 1; rank <= 13; rank++) {
        deck.push({
          id: `${suit}-${rank}`,
          suit,
          rank,
          faceUp: false,
        });
      }
    }

    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
  }

  const tableau: SolitaireCard[][] = Array.from({ length: 7 }, () => []);
  let cursor = 0;

  for (let col = 0; col < 7; col++) {
    for (let row = 0; row <= col; row++) {
      const card = { ...deck[cursor++], faceUp: row === col };
      tableau[col].push(card);
    }
  }

  const stock = deck.slice(cursor).map((c) => ({ ...c, faceUp: false }));

  return {
    stock,
    waste: [],
    foundations: [[], [], [], []],
    tableau,
    moves: 0,
  };
}

const SUIT_INDEX: Record<Suit, number> = {
  spades: 0,
  hearts: 1,
  clubs: 2,
  diamonds: 3,
};

function encodeCard(c: SolitaireCard): number {
  return (SUIT_INDEX[c.suit] << 4) | c.rank;
}

function cardSuit(code: number): number {
  return code >> 4;
}

function cardRank(code: number): number {
  return code & 15;
}

function isRedCode(code: number): boolean {
  const s = code >> 4;
  return s === 1 || s === 3;
}

interface CompactKlondike {
  f: [number, number, number, number];
  stock: number[];
  waste: number[];
  cols: number[][];
  down: number[];
  steps: number;
}

function cloneCompactKlondike(s: CompactKlondike): CompactKlondike {
  return {
    f: [s.f[0], s.f[1], s.f[2], s.f[3]],
    stock: s.stock.slice(),
    waste: s.waste.slice(),
    cols: s.cols.map((c) => c.slice()),
    down: s.down.slice(),
    steps: s.steps,
  };
}

function isSafeToFoundation(code: number, f: [number, number, number, number]): boolean {
  const s = cardSuit(code);
  const r = cardRank(code);
  if (f[s] !== r - 1) return false;
  if (r <= 2) return true;
  if (isRedCode(code)) {
    return f[0] >= r - 1 && f[2] >= r - 1;
  }
  return f[1] >= r - 1 && f[3] >= r - 1;
}

function simplifyKlondike(s: CompactKlondike): void {
  let moved = true;
  while (moved) {
    moved = false;
    // Flip any newly exposed tableau cards
    for (let i = 0; i < 7; i++) {
      if (s.cols[i].length > 0 && s.down[i] >= s.cols[i].length) {
        s.down[i] = s.cols[i].length - 1;
      }
    }
    if (s.waste.length > 0) {
      const top = s.waste[s.waste.length - 1];
      if (isSafeToFoundation(top, s.f)) {
        s.waste.pop();
        s.f[cardSuit(top)] += 1;
        moved = true;
        continue;
      }
    }
    for (let i = 0; i < 7; i++) {
      const col = s.cols[i];
      if (col.length === 0) continue;
      const top = col[col.length - 1];
      if (isSafeToFoundation(top, s.f)) {
        col.pop();
        s.f[cardSuit(top)] += 1;
        if (col.length > 0 && s.down[i] >= col.length) {
          s.down[i] = col.length - 1;
        }
        moved = true;
        break;
      }
    }
  }
}

function hashKlondike(s: CompactKlondike): string {
  return (
    s.f.join(',') +
    '|' +
    s.stock.join(',') +
    '|' +
    s.waste.join(',') +
    '|' +
    s.cols.map((c, i) => `${s.down[i]}:${c.join(',')}`).join(';')
  );
}

function scoreKlondike(s: CompactKlondike): number {
  const fTotal = s.f[0] + s.f[1] + s.f[2] + s.f[3];
  let downTotal = 0;
  let emptyCols = 0;
  for (let i = 0; i < 7; i++) {
    downTotal += s.down[i];
    if (s.cols[i].length === 0) emptyCols++;
  }
  return fTotal * 60 - downTotal * 25 + emptyCols * 10 - s.steps;
}

export function isSolitaireDealWinnable(initial: SolitaireState, maxNodes = 4000): boolean {
  const start: CompactKlondike = {
    f: [
      initial.foundations[0].length,
      initial.foundations[1].length,
      initial.foundations[2].length,
      initial.foundations[3].length,
    ],
    stock: initial.stock.map(encodeCard),
    waste: initial.waste.map(encodeCard),
    cols: initial.tableau.map((col) => col.map(encodeCard)),
    down: initial.tableau.map((col) => {
      let d = 0;
      for (const c of col) {
        if (!c.faceUp) d++;
      }
      return d;
    }),
    steps: 0,
  };

  simplifyKlondike(start);

  const isDone = (s: CompactKlondike): boolean => {
    if (s.f[0] + s.f[1] + s.f[2] + s.f[3] === 52) return true;
    if (s.stock.length === 0 && s.waste.length === 0 && s.down.every((d) => d === 0)) {
      return s.cols.every((col) => {
        for (let i = 0; i < col.length - 1; i++) {
          if (isRedCode(col[i]) === isRedCode(col[i + 1])) return false;
          if (cardRank(col[i]) !== cardRank(col[i + 1]) + 1) return false;
        }
        return true;
      });
    }
    return false;
  };

  if (isDone(start)) return true;

  // Max-heap on score
  const heap: Array<{ state: CompactKlondike; score: number }> = [
    { state: start, score: scoreKlondike(start) },
  ];
  const push = (item: { state: CompactKlondike; score: number }) => {
    heap.push(item);
    let idx = heap.length - 1;
    while (idx > 0) {
      const parent = (idx - 1) >> 1;
      if (heap[parent].score >= heap[idx].score) break;
      [heap[parent], heap[idx]] = [heap[idx], heap[parent]];
      idx = parent;
    }
  };
  const pop = (): CompactKlondike | undefined => {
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

  const visited = new Set<string>([hashKlondike(start)]);
  let expanded = 0;

  const enqueue = (next: CompactKlondike): boolean => {
    simplifyKlondike(next);
    if (isDone(next)) return true;
    const h = hashKlondike(next);
    if (!visited.has(h)) {
      visited.add(h);
      push({ state: next, score: scoreKlondike(next) });
    }
    return false;
  };

  while (heap.length > 0 && expanded < maxNodes) {
    const cur = pop()!;
    expanded++;

    // 1. Move tableau card/run to another column
    for (let src = 0; src < 7; src++) {
      const srcCol = cur.cols[src];
      if (srcCol.length === 0) continue;
      const minUp = cur.down[src];

      // Try moving top card to foundation
      const topCard = srcCol[srcCol.length - 1];
      if (cur.f[cardSuit(topCard)] === cardRank(topCard) - 1) {
        const next = cloneCompactKlondike(cur);
        next.cols[src].pop();
        next.f[cardSuit(topCard)] += 1;
        next.steps += 1;
        if (enqueue(next)) return true;
      }

      // Move maximal face-up run (or split right above a card playable to foundation)
      for (let idx = minUp; idx < srcCol.length; idx++) {
        if (idx > minUp) {
          const below = srcCol[idx - 1];
          if (cur.f[cardSuit(below)] !== cardRank(below) - 1) continue;
        }
        const moving = srcCol[idx];
        const movingRank = cardRank(moving);
        const movingRed = isRedCode(moving);

        let movedToEmpty = false;
        for (let dst = 0; dst < 7; dst++) {
          if (dst === src) continue;
          const dstCol = cur.cols[dst];
          if (dstCol.length === 0) {
            if (movingRank !== 13 || idx === 0 || movedToEmpty) continue;
            movedToEmpty = true;
          } else {
            const dstTop = dstCol[dstCol.length - 1];
            if (isRedCode(dstTop) === movingRed || cardRank(dstTop) !== movingRank + 1) {
              continue;
            }
          }
          const next = cloneCompactKlondike(cur);
          const slice = next.cols[src].splice(idx);
          next.cols[dst].push(...slice);
          next.steps += 1;
          if (enqueue(next)) return true;
        }
      }
    }

    // 2. Move waste top card to foundation or tableau
    if (cur.waste.length > 0) {
      const wCard = cur.waste[cur.waste.length - 1];
      if (cur.f[cardSuit(wCard)] === cardRank(wCard) - 1) {
        const next = cloneCompactKlondike(cur);
        next.waste.pop();
        next.f[cardSuit(wCard)] += 1;
        next.steps += 1;
        if (enqueue(next)) return true;
      }
      const wRank = cardRank(wCard);
      const wRed = isRedCode(wCard);
      let movedEmpty = false;
      for (let dst = 0; dst < 7; dst++) {
        const dstCol = cur.cols[dst];
        if (dstCol.length === 0) {
          if (wRank !== 13 || movedEmpty) continue;
          movedEmpty = true;
        } else {
          const dstTop = dstCol[dstCol.length - 1];
          if (isRedCode(dstTop) === wRed || cardRank(dstTop) !== wRank + 1) {
            continue;
          }
        }
        const next = cloneCompactKlondike(cur);
        next.waste.pop();
        next.cols[dst].push(wCard);
        next.steps += 1;
        if (enqueue(next)) return true;
      }
    }

    // 3. Draw from stock or recycle waste
    if (cur.stock.length > 0) {
      const next = cloneCompactKlondike(cur);
      next.waste.push(next.stock.pop()!);
      next.steps += 1;
      if (enqueue(next)) return true;
    } else if (cur.waste.length > 0) {
      const next = cloneCompactKlondike(cur);
      next.stock = next.waste.reverse();
      next.waste = [];
      next.steps += 1;
      if (enqueue(next)) return true;
    }
  }

  return false;
}

function buildGuaranteedWinnableSolitaireFallback(): SolitaireState {
  // Ordered deck arranged so aces and low cards surface cleanly
  const suits: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];
  const deck: SolitaireCard[] = [];
  for (let rank = 13; rank >= 1; rank--) {
    for (const suit of suits) {
      deck.push({
        id: `${suit}-${rank}`,
        suit,
        rank,
        faceUp: false,
      });
    }
  }
  return createRawSolitaireDeal(deck);
}

export function dealSolitaire(): SolitaireState {
  for (let attempt = 0; attempt < 40; attempt++) {
    const deal = createRawSolitaireDeal();
    if (isSolitaireDealWinnable(deal)) {
      return deal;
    }
  }
  return buildGuaranteedWinnableSolitaireFallback();
}

export function canMoveToFoundation(card: SolitaireCard, pile: SolitaireCard[]): boolean {
  if (pile.length === 0) return card.rank === 1;
  const top = pile[pile.length - 1];
  return top.suit === card.suit && card.rank === top.rank + 1;
}

export function canMoveToTableau(card: SolitaireCard, column: SolitaireCard[]): boolean {
  if (column.length === 0) return card.rank === 13;
  const top = column[column.length - 1];
  if (!top.faceUp) return false;
  return isRedSuit(card.suit) !== isRedSuit(top.suit) && card.rank === top.rank - 1;
}

export function isSolitaireWon(s: SolitaireState): boolean {
  return s.foundations.every((pile) => pile.length === 13);
}

export function canAutoComplete(s: SolitaireState): boolean {
  if (isSolitaireWon(s)) return false;
  if (s.stock.length > 0 || s.waste.length > 0) return false;
  return s.tableau.every((col) => col.every((card) => card.faceUp));
}

export function stepAutoComplete(s: SolitaireState): SolitaireState | null {
  for (let colIdx = 0; colIdx < 7; colIdx++) {
    const col = s.tableau[colIdx];
    if (col.length === 0) continue;
    const top = col[col.length - 1];
    for (let fIdx = 0; fIdx < 4; fIdx++) {
      if (canMoveToFoundation(top, s.foundations[fIdx])) {
        const next = cloneSolitaire(s);
        const moved = next.tableau[colIdx].pop()!;
        next.foundations[fIdx].push(moved);
        next.moves += 1;
        return next;
      }
    }
  }
  return null;
}
