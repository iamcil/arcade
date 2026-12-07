import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import {
  playExplosionSound,
  playFlagSound,
  playRevealSound,
  playWinSound,
} from '../../lib/sound';
import { IconButton } from '../ui/IconButton';
import { SelectDropdown, type SelectOption } from '../ui/SelectDropdown';
import { GameEndModal } from './GameEndModal';

interface TicTacToeGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

type Mark = 'X' | 'O';
type Cell = Mark | null;
type GameMode = 'easy' | 'medium' | 'hard' | 'unbeatable' | '2p';

function normalizeDifficulty(value: unknown): GameMode {
  if (
    value === 'easy' ||
    value === 'medium' ||
    value === 'hard' ||
    value === 'unbeatable' ||
    value === '2p'
  ) {
    return value;
  }
  if (value === 'smart') return 'medium';
  return 'unbeatable';
}

interface TicTacToeSession {
  board: Cell[];
  difficulty: GameMode;
  playerMark: Mark;
  wins: number;
  draws: number;
  losses: number;
  p1Wins?: number;
  p2Draws?: number;
  p2Wins?: number;
}

const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

function checkWinner(board: Cell[]): { winner: Mark | 'draw' | null; line: number[] | null } {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line };
    }
  }
  if (board.every((cell) => cell !== null)) {
    return { winner: 'draw', line: null };
  }
  return { winner: null, line: null };
}

function minimax(
  board: Cell[],
  depth: number,
  isMaximizing: boolean,
  aiMark: Mark,
  humanMark: Mark
): number {
  const { winner } = checkWinner(board);
  if (winner === aiMark) return 10 - depth;
  if (winner === humanMark) return depth - 10;
  if (winner === 'draw') return 0;

  if (isMaximizing) {
    let best = -Infinity;
    for (let i = 0; i < 9; i++) {
      if (board[i] === null) {
        board[i] = aiMark;
        best = Math.max(best, minimax(board, depth + 1, false, aiMark, humanMark));
        board[i] = null;
      }
    }
    return best;
  } else {
    let best = Infinity;
    for (let i = 0; i < 9; i++) {
      if (board[i] === null) {
        board[i] = humanMark;
        best = Math.min(best, minimax(board, depth + 1, true, aiMark, humanMark));
        board[i] = null;
      }
    }
    return best;
  }
}

function pickAiMove(
  board: Cell[],
  aiMark: Mark,
  difficulty: Exclude<GameMode, '2p'>
): number {
  const humanMark: Mark = aiMark === 'X' ? 'O' : 'X';
  const empty: number[] = [];
  for (let i = 0; i < 9; i++) {
    if (board[i] === null) empty.push(i);
  }
  if (empty.length === 0) return -1;

  // Opening shortcut for speed + variety when board is empty
  if (empty.length === 9) {
    const openings = [0, 2, 4, 6, 8];
    return openings[Math.floor(Math.random() * openings.length)];
  }

  if (difficulty === 'easy') {
    if (Math.random() < 0.4) {
      for (const idx of empty) {
        board[idx] = aiMark;
        if (checkWinner(board).winner === aiMark) {
          board[idx] = null;
          return idx;
        }
        board[idx] = null;
      }
    }
    return empty[Math.floor(Math.random() * empty.length)];
  }

  if (difficulty === 'medium' || difficulty === 'hard') {
    // 1. Always take an immediate win
    for (const idx of empty) {
      board[idx] = aiMark;
      if (checkWinner(board).winner === aiMark) {
        board[idx] = null;
        return idx;
      }
      board[idx] = null;
    }

    // 2. Block immediate threat (always on hard, ~65% on medium)
    const blockChance = difficulty === 'hard' ? 1 : 0.65;
    if (Math.random() < blockChance) {
      for (const idx of empty) {
        board[idx] = humanMark;
        if (checkWinner(board).winner === humanMark) {
          board[idx] = null;
          return idx;
        }
        board[idx] = null;
      }
    }

    // 3. Mix positional variety with minimax
    const randomPlayChance = difficulty === 'hard' ? 0.25 : 0.55;
    if (Math.random() < randomPlayChance) {
      const preferred = empty.filter(
        (i) => i === 4 || i === 0 || i === 2 || i === 6 || i === 8
      );
      const pool = preferred.length > 0 ? preferred : empty;
      return pool[Math.floor(Math.random() * pool.length)];
    }
  }

  let bestScore = -Infinity;
  let bestMoves: number[] = [];
  for (const idx of empty) {
    board[idx] = aiMark;
    const score = minimax(board, 0, false, aiMark, humanMark);
    board[idx] = null;
    if (score > bestScore) {
      bestScore = score;
      bestMoves = [idx];
    } else if (score === bestScore) {
      bestMoves.push(idx);
    }
  }

  return bestMoves[Math.floor(Math.random() * bestMoves.length)];
}

export function TicTacToeGame({ hideStats, fullscreen }: TicTacToeGameProps) {
  const saved = useRef(loadGameSession<TicTacToeSession>('tic-tac-toe')).current;

  const [difficulty, setDifficulty] = useState<GameMode>(() =>
    normalizeDifficulty(saved?.difficulty)
  );
  const [playerMark, setPlayerMark] = useState<Mark>(saved?.playerMark ?? 'X');
  const [board, setBoard] = useState<Cell[]>(() =>
    saved?.board?.length === 9 ? saved.board : Array(9).fill(null)
  );
  const [wins, setWins] = useState<number>(saved?.wins ?? 0);
  const [draws, setDraws] = useState<number>(saved?.draws ?? 0);
  const [losses, setLosses] = useState<number>(saved?.losses ?? 0);
  const [p1Wins, setP1Wins] = useState<number>(saved?.p1Wins ?? 0);
  const [p2Draws, setP2Draws] = useState<number>(saved?.p2Draws ?? 0);
  const [p2Wins, setP2Wins] = useState<number>(saved?.p2Wins ?? 0);

  const result = checkWinner(board);
  const [endModalOpen, setEndModalOpen] = useState<boolean>(result.winner !== null);

  const isTwoPlayer = difficulty === '2p';
  const aiMark: Mark = playerMark === 'X' ? 'O' : 'X';
  const xCount = board.filter((c) => c === 'X').length;
  const oCount = board.filter((c) => c === 'O').length;
  const currentTurn: Mark = xCount === oCount ? 'X' : 'O';
  const isAiTurn = !isTwoPlayer && result.winner === null && currentTurn === aiMark;

  const latestRef = useRef<TicTacToeSession>({
    board,
    difficulty,
    playerMark,
    wins,
    draws,
    losses,
    p1Wins,
    p2Draws,
    p2Wins,
  });
  latestRef.current = {
    board,
    difficulty,
    playerMark,
    wins,
    draws,
    losses,
    p1Wins,
    p2Draws,
    p2Wins,
  };

  useEffect(() => {
    saveGameSession('tic-tac-toe', latestRef.current);
  }, [board, difficulty, playerMark, wins, draws, losses, p1Wins, p2Draws, p2Wins]);

  const finishMatch = useCallback(
    (winner: Mark | 'draw') => {
      if (isTwoPlayer) {
        if (winner === 'X') {
          setP1Wins((w) => w + 1);
          playWinSound();
        } else if (winner === 'O') {
          setP2Wins((w) => w + 1);
          playWinSound();
        } else {
          setP2Draws((d) => d + 1);
          playFlagSound(false);
        }
        setEndModalOpen(true);
        return;
      }

      if (winner === playerMark) {
        setWins((w) => w + 1);
        playWinSound();
      } else if (winner === 'draw') {
        setDraws((d) => d + 1);
        playFlagSound(false);
      } else {
        setLosses((l) => l + 1);
        playExplosionSound();
      }
      setEndModalOpen(true);
    },
    [isTwoPlayer, playerMark]
  );

  // Trigger AI move when it's AI's turn
  useEffect(() => {
    if (difficulty === '2p' || !isAiTurn) return;
    const timer = window.setTimeout(() => {
      const copy = [...board];
      const move = pickAiMove(copy, aiMark, difficulty);
      if (move < 0) return;
      copy[move] = aiMark;
      setBoard(copy);
      const nextResult = checkWinner(copy);
      if (nextResult.winner) {
        finishMatch(nextResult.winner);
      } else {
        playRevealSound(false);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [aiMark, board, difficulty, finishMatch, isAiTurn]);

  const startNewRound = useCallback(
    (nextPlayerMark = playerMark, nextDifficulty = difficulty) => {
      setPlayerMark(nextPlayerMark);
      setDifficulty(nextDifficulty);
      setBoard(Array(9).fill(null));
      setEndModalOpen(false);
    },
    [difficulty, playerMark]
  );

  const handleCellClick = useCallback(
    (idx: number) => {
      if (result.winner !== null || isAiTurn || board[idx] !== null) return;
      const mark = isTwoPlayer ? currentTurn : playerMark;
      const next = [...board];
      next[idx] = mark;
      setBoard(next);
      const nextResult = checkWinner(next);
      if (nextResult.winner) {
        finishMatch(nextResult.winner);
      } else {
        playRevealSound(mark === 'X');
      }
    },
    [board, currentTurn, finishMatch, isAiTurn, isTwoPlayer, playerMark, result.winner]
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

      if (event.key === ' ' && result.winner !== null) {
        if (target?.tagName === 'BUTTON') target.blur();
        event.preventDefault();
        startNewRound();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [endModalOpen, result.winner, startNewRound]);

  const difficultyOptions: SelectOption<GameMode>[] = [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' },
    { value: 'unbeatable', label: 'Unbeatable' },
    { value: '2p', label: '2 Players' },
  ];

  const modalTitle = isTwoPlayer
    ? result.winner === 'X'
      ? 'X Won'
      : result.winner === 'O'
        ? 'O Won'
        : 'Draw'
    : result.winner === playerMark
      ? 'You Won'
      : result.winner === 'draw'
        ? 'Draw'
        : 'AI Won';

  const modalMetric = isTwoPlayer
    ? `${p1Wins}X · ${p2Draws}D · ${p2Wins}O`
    : `${wins}W · ${draws}D · ${losses}L`;

  return (
    <div className="w-full max-w-[340px] flex flex-col items-center gap-4">
      {!fullscreen && (
        <div className="w-full flex items-center justify-between gap-2">
          {!hideStats ? (
            isTwoPlayer ? (
              <div className="flex items-center gap-2.5 font-mono tabular-nums text-xs font-semibold">
                <span className="text-ink-strong">{p1Wins}X</span>
                <span className="text-ink-subtle">{p2Draws}D</span>
                <span className="text-ink-muted">{p2Wins}O</span>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 font-mono tabular-nums text-xs font-semibold">
                <span className="text-ink-strong">{wins}W</span>
                <span className="text-ink-subtle">{draws}D</span>
                <span className="text-ink-muted">{losses}L</span>
              </div>
            )
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <SelectDropdown
              value={difficulty}
              options={difficultyOptions}
              onChange={(nextDiff) => startNewRound(playerMark, nextDiff)}
              ariaLabel="Select game mode or AI difficulty"
              className="w-32"
            />

            {!isTwoPlayer && (
              <button
                type="button"
                onClick={() => startNewRound(playerMark === 'X' ? 'O' : 'X', difficulty)}
                aria-label={`Play as ${playerMark === 'X' ? 'O' : 'X'}`}
                title={`Playing as ${playerMark} (click to switch)`}
                className="h-9 w-9 rounded-lg border border-line bg-surface hover:bg-hover hover:border-line-strong font-mono text-sm font-bold text-ink-strong transition-colors cursor-pointer"
              >
                {playerMark}
              </button>
            )}

            <IconButton
              variant="solid"
              size="lg"
              label="New match"
              onClick={() => startNewRound()}
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
          </div>
        </div>
      )}

      {isTwoPlayer && (
        <div className="w-full flex items-center justify-between px-1 text-xs font-mono font-semibold text-ink-subtle">
          <span>Pass &amp; Play</span>
          <span className="text-ink-strong">
            {result.winner === null
              ? `${currentTurn}'s turn`
              : result.winner === 'draw'
                ? 'Draw'
                : `${result.winner} won`}
          </span>
        </div>
      )}

      <div className="w-full aspect-square bg-subtle border border-line rounded-xl p-2.5 grid grid-cols-3 grid-rows-3 gap-2 select-none">
        {board.map((cell, idx) => {
          const isWinCell = result.line?.includes(idx) ?? false;
          const aiWon = !isTwoPlayer && result.winner === aiMark;
          return (
            <button
              key={idx}
              type="button"
              disabled={cell !== null || result.winner !== null || isAiTurn}
              onClick={() => handleCellClick(idx)}
              aria-label={`Cell ${idx + 1}${cell ? `, ${cell}` : ''}`}
              className={`rounded-lg border flex items-center justify-center transition-colors duration-150 ${
                isWinCell
                  ? aiWon
                    ? 'bg-danger border-danger-line text-danger-ink'
                    : 'bg-accent border-transparent text-accent-fg'
                  : cell !== null
                    ? 'bg-surface border-line text-ink-strong'
                    : 'bg-surface border-line hover:bg-hover hover:border-line-strong cursor-pointer text-ink-strong'
              }`}
            >
              {cell === 'X' && (
                <svg viewBox="0 0 32 32" className="w-10 h-10" fill="none">
                  <path
                    d="M8 8L24 24M24 8L8 24"
                    stroke="currentColor"
                    strokeWidth="2.75"
                    strokeLinecap="round"
                  />
                </svg>
              )}
              {cell === 'O' && (
                <svg viewBox="0 0 32 32" className="w-10 h-10" fill="none">
                  <circle
                    cx="16"
                    cy="16"
                    r="8.5"
                    stroke="currentColor"
                    strokeWidth="2.75"
                  />
                </svg>
              )}
            </button>
          );
        })}
      </div>

      <GameEndModal
        open={endModalOpen && result.winner !== null}
        outcome={!isTwoPlayer && result.winner === aiMark ? 'lost' : 'won'}
        title={modalTitle}
        metric={modalMetric}
        onClose={() => setEndModalOpen(false)}
        onRestart={() => startNewRound()}
      />
    </div>
  );
}
