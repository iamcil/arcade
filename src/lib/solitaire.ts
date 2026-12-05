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

export function dealSolitaire(): SolitaireState {
  const suits: Suit[] = ['spades', 'hearts', 'clubs', 'diamonds'];
  const deck: SolitaireCard[] = [];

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
