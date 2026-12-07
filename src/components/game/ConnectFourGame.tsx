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

interface ConnectFourGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

const ROWS = 6;
const COLS = 7;
const COL_ORDER = [3, 2, 4, 1, 5, 0, 6];

type Disc = 0 | 1 | 2;
type GameMode = 'easy' | 'medium' | 'hard' | '2p';

function normalizeLevel(value: unknown): GameMode {
  if (value === 'easy' || value === 'medium' || value === 'hard' || value === '2p') {
    return value;
  }
  if (value === 'smart') return 'medium';
  return 'hard';
}

interface ConnectFourSession {
  board: Disc[][];
  difficulty: GameMode;
  playerDisc: 1 | 2;
  wins: number;
  draws: number;
  losses: number;
  p1Wins?: number;
  p2Draws?: number;
  p2Wins?: number;
}

function createEmptyBoard(): Disc[][] {
  return Array.from({ length: ROWS }, () => Array<Disc>(COLS).fill(0));
}

function getDropRow(board: Disc[][], col: number): number {
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r][col] === 0) return r;
  }
  return -1;
}

function checkWinner(board: Disc[][]): {
  winner: 1 | 2 | 'draw' | null;
  line: Array<[number, number]> | null;
} {
  const dirs: Array<[number, number]> = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const p = board[r][c];
      if (p === 0) continue;
      for (const [dr, dc] of dirs) {
        const line: Array<[number, number]> = [[r, c]];
        for (let k = 1; k < 4; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS || board[nr][nc] !== p) {
            break;
          }
          line.push([nr, nc]);
        }
        if (line.length === 4) {
          return { winner: p, line };
        }
      }
    }
  }

  if (board[0].every((cell) => cell !== 0)) {
    return { winner: 'draw', line: null };
  }
  return { winner: null, line: null };
}

function scoreWindow(cells: Disc[], aiDisc: 1 | 2, humanDisc: 1 | 2): number {
  let ai = 0;
  let human = 0;
  let empty = 0;
  for (const v of cells) {
    if (v === aiDisc) ai++;
    else if (v === humanDisc) human++;
    else empty++;
  }
  if (ai === 4) return 10000;
  if (human === 4) return -10000;
  if (ai === 3 && empty === 1) return 12;
  if (ai === 2 && empty === 2) return 3;
  if (human === 3 && empty === 1) return -16;
  if (human === 2 && empty === 2) return -2;
  return 0;
}

function evaluateBoard(board: Disc[][], aiDisc: 1 | 2, humanDisc: 1 | 2): number {
  let score = 0;
  // Center column control preference
  for (let r = 0; r < ROWS; r++) {
    if (board[r][3] === aiDisc) score += 4;
    else if (board[r][3] === humanDisc) score -= 4;
  }

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c <= COLS - 4; c++) {
      score += scoreWindow(
        [board[r][c], board[r][c + 1], board[r][c + 2], board[r][c + 3]],
        aiDisc,
        humanDisc
      );
    }
  }
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r <= ROWS - 4; r++) {
      score += scoreWindow(
        [board[r][c], board[r + 1][c], board[r + 2][c], board[r + 3][c]],
        aiDisc,
        humanDisc
      );
    }
  }
  for (let r = 0; r <= ROWS - 4; r++) {
    for (let c = 0; c <= COLS - 4; c++) {
      score += scoreWindow(
        [board[r][c], board[r + 1][c + 1], board[r + 2][c + 2], board[r + 3][c + 3]],
        aiDisc,
        humanDisc
      );
    }
  }
  for (let r = 0; r <= ROWS - 4; r++) {
    for (let c = 3; c < COLS; c++) {
      score += scoreWindow(
        [board[r][c], board[r + 1][c - 1], board[r + 2][c - 2], board[r + 3][c - 3]],
        aiDisc,
        humanDisc
      );
    }
  }
  return score;
}

function alphabeta(
  board: Disc[][],
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  aiDisc: 1 | 2,
  humanDisc: 1 | 2
): number {
  const res = checkWinner(board);
  if (res.winner === aiDisc) return 100000 + depth;
  if (res.winner === humanDisc) return -100000 - depth;
  if (res.winner === 'draw') return 0;
  if (depth === 0) return evaluateBoard(board, aiDisc, humanDisc);

  if (maximizing) {
    let best = -Infinity;
    for (const col of COL_ORDER) {
      const r = getDropRow(board, col);
      if (r === -1) continue;
      board[r][col] = aiDisc;
      best = Math.max(
        best,
        alphabeta(board, depth - 1, alpha, beta, false, aiDisc, humanDisc)
      );
      board[r][col] = 0;
      alpha = Math.max(alpha, best);
      if (alpha >= beta) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const col of COL_ORDER) {
      const r = getDropRow(board, col);
      if (r === -1) continue;
      board[r][col] = humanDisc;
      best = Math.min(
        best,
        alphabeta(board, depth - 1, alpha, beta, true, aiDisc, humanDisc)
      );
      board[r][col] = 0;
      beta = Math.min(beta, best);
      if (alpha >= beta) break;
    }
    return best;
  }
}

function pickConnectFourMove(
  board: Disc[][],
  aiDisc: 1 | 2,
  difficulty: Exclude<GameMode, '2p'>
): number {
  const humanDisc: 1 | 2 = aiDisc === 1 ? 2 : 1;
  const validCols = COL_ORDER.filter((c) => getDropRow(board, c) !== -1);
  if (validCols.length === 0) return -1;

  if (difficulty === 'easy') {
    if (Math.random() < 0.5) {
      for (const col of validCols) {
        const r = getDropRow(board, col);
        board[r][col] = aiDisc;
        if (checkWinner(board).winner === aiDisc) {
          board[r][col] = 0;
          return col;
        }
        board[r][col] = 0;
      }
    }
    if (Math.random() < 0.3) {
      for (const col of validCols) {
        const r = getDropRow(board, col);
        board[r][col] = humanDisc;
        if (checkWinner(board).winner === humanDisc) {
          board[r][col] = 0;
          return col;
        }
        board[r][col] = 0;
      }
    }
    return validCols[Math.floor(Math.random() * validCols.length)];
  }

  // Immediate win check
  for (const col of validCols) {
    const r = getDropRow(board, col);
    board[r][col] = aiDisc;
    if (checkWinner(board).winner === aiDisc) {
      board[r][col] = 0;
      return col;
    }
    board[r][col] = 0;
  }

  // Immediate block check
  for (const col of validCols) {
    const r = getDropRow(board, col);
    board[r][col] = humanDisc;
    if (checkWinner(board).winner === humanDisc) {
      board[r][col] = 0;
      return col;
    }
    board[r][col] = 0;
  }

  const depth = difficulty === 'hard' ? 5 : 2;
  let bestScore = -Infinity;
  let bestCols: number[] = [];

  for (const col of validCols) {
    const r = getDropRow(board, col);
    board[r][col] = aiDisc;
    const score = alphabeta(
      board,
      depth,
      -Infinity,
      Infinity,
      false,
      aiDisc,
      humanDisc
    );
    board[r][col] = 0;
    if (score > bestScore) {
      bestScore = score;
      bestCols = [col];
    } else if (score === bestScore) {
      bestCols.push(col);
    }
  }

  if (difficulty === 'medium' && Math.random() < 0.2 && validCols.length > 1) {
    return validCols[Math.floor(Math.random() * Math.min(3, validCols.length))];
  }

  return bestCols[0] ?? validCols[0];
}

export function ConnectFourGame({ hideStats, fullscreen }: ConnectFourGameProps) {
  const saved = useRef(loadGameSession<ConnectFourSession>('connect-four')).current;

  const [difficulty, setDifficulty] = useState<GameMode>(() =>
    normalizeLevel(saved?.difficulty)
  );
  const [playerDisc, setPlayerDisc] = useState<1 | 2>(saved?.playerDisc ?? 1);
  const [board, setBoard] = useState<Disc[][]>(() =>
    saved?.board?.length === ROWS && saved.board[0]?.length === COLS
      ? saved.board
      : createEmptyBoard()
  );
  const [wins, setWins] = useState<number>(saved?.wins ?? 0);
  const [draws, setDraws] = useState<number>(saved?.draws ?? 0);
  const [losses, setLosses] = useState<number>(saved?.losses ?? 0);
  const [p1Wins, setP1Wins] = useState<number>(saved?.p1Wins ?? 0);
  const [p2Draws, setP2Draws] = useState<number>(saved?.p2Draws ?? 0);
  const [p2Wins, setP2Wins] = useState<number>(saved?.p2Wins ?? 0);
  const [hoverCol, setHoverCol] = useState<number | null>(null);
  const [lastMove, setLastMove] = useState<{ r: number; c: number } | null>(null);

  const result = checkWinner(board);
  const [endModalOpen, setEndModalOpen] = useState<boolean>(result.winner !== null);

  const isTwoPlayer = difficulty === '2p';
  const aiDisc: 1 | 2 = playerDisc === 1 ? 2 : 1;
  const count1 = board.flat().filter((v) => v === 1).length;
  const count2 = board.flat().filter((v) => v === 2).length;
  const currentTurn: 1 | 2 = count1 === count2 ? 1 : 2;
  const isAiTurn = !isTwoPlayer && result.winner === null && currentTurn === aiDisc;

  const latestRef = useRef<ConnectFourSession>({
    board,
    difficulty,
    playerDisc,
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
    playerDisc,
    wins,
    draws,
    losses,
    p1Wins,
    p2Draws,
    p2Wins,
  };

  useEffect(() => {
    saveGameSession('connect-four', latestRef.current);
  }, [board, difficulty, playerDisc, wins, draws, losses, p1Wins, p2Draws, p2Wins]);

  const finishMatch = useCallback(
    (winner: 1 | 2 | 'draw') => {
      if (isTwoPlayer) {
        if (winner === 1) {
          setP1Wins((w) => w + 1);
          playWinSound();
        } else if (winner === 2) {
          setP2Wins((w) => w + 1);
          playWinSound();
        } else {
          setP2Draws((d) => d + 1);
          playFlagSound(false);
        }
        setEndModalOpen(true);
        return;
      }

      if (winner === playerDisc) {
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
    [isTwoPlayer, playerDisc]
  );

  useEffect(() => {
    if (difficulty === '2p' || !isAiTurn) return;
    const timer = window.setTimeout(() => {
      const copy = board.map((row) => [...row]);
      const col = pickConnectFourMove(copy, aiDisc, difficulty);
      if (col < 0) return;
      const row = getDropRow(copy, col);
      if (row < 0) return;
      copy[row][col] = aiDisc;
      setBoard(copy);
      setLastMove({ r: row, c: col });

      const nextResult = checkWinner(copy);
      if (nextResult.winner) {
        finishMatch(nextResult.winner);
      } else {
        playRevealSound(false);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [aiDisc, board, difficulty, finishMatch, isAiTurn]);

  const startNewRound = useCallback(
    (nextPlayerDisc = playerDisc, nextDiff = difficulty) => {
      setPlayerDisc(nextPlayerDisc);
      setDifficulty(nextDiff);
      setBoard(createEmptyBoard());
      setLastMove(null);
      setEndModalOpen(false);
    },
    [difficulty, playerDisc]
  );

  const handleColClick = useCallback(
    (col: number) => {
      if (result.winner !== null || isAiTurn) return;
      const row = getDropRow(board, col);
      if (row === -1) return;
      const disc = isTwoPlayer ? currentTurn : playerDisc;
      const next = board.map((r) => [...r]);
      next[row][col] = disc;
      setBoard(next);
      setLastMove({ r: row, c: col });

      const nextResult = checkWinner(next);
      if (nextResult.winner) {
        finishMatch(nextResult.winner);
      } else {
        playRevealSound(disc === 1);
      }
    },
    [board, currentTurn, finishMatch, isAiTurn, isTwoPlayer, playerDisc, result.winner]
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
    { value: '2p', label: '2 Players' },
  ];

  const modalTitle = isTwoPlayer
    ? result.winner === 1
      ? 'Player 1 Won'
      : result.winner === 2
        ? 'Player 2 Won'
        : 'Draw'
    : result.winner === playerDisc
      ? 'You Won'
      : result.winner === 'draw'
        ? 'Draw'
        : 'AI Won';

  const modalMetric = isTwoPlayer
    ? `P1 ${p1Wins} · ${p2Draws}D · P2 ${p2Wins}`
    : `${wins}W · ${draws}D · ${losses}L`;

  const previewRow =
    hoverCol !== null && result.winner === null && !isAiTurn
      ? getDropRow(board, hoverCol)
      : -1;

  return (
    <div className="w-full max-w-[400px] flex flex-col items-center gap-4">
      {!fullscreen && (
        <div className="w-full flex items-center justify-between gap-2">
          {!hideStats ? (
            isTwoPlayer ? (
              <div className="flex items-center gap-2 font-mono tabular-nums text-xs font-semibold">
                <span className="text-ink-strong">P1 {p1Wins}</span>
                <span className="text-ink-subtle">{p2Draws}D</span>
                <span className="text-ink-muted">P2 {p2Wins}</span>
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

          <div className="flex items-center gap-1.5 sm:gap-2">
            <SelectDropdown
              value={difficulty}
              options={difficultyOptions}
              onChange={(nextDiff) => startNewRound(playerDisc, nextDiff)}
              ariaLabel="Select Connect Four mode or AI difficulty"
              className="w-28 sm:w-32"
            />

            {!isTwoPlayer && (
              <button
                type="button"
                onClick={() => startNewRound(playerDisc === 1 ? 2 : 1, difficulty)}
                aria-label={`Play ${playerDisc === 1 ? '2nd' : '1st'}`}
                title={`Going ${playerDisc === 1 ? '1st' : '2nd'} (click to switch)`}
                className="h-9 px-2.5 rounded-lg border border-line bg-surface hover:bg-hover hover:border-line-strong font-mono text-xs font-semibold text-ink-strong transition-colors cursor-pointer"
              >
                {playerDisc === 1 ? '1st' : '2nd'}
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
          <span className="flex items-center gap-1.5 text-ink-strong">
            <span
              className={`inline-flex items-center justify-center w-3 h-3 rounded-full ${
                (result.winner === 1 || (result.winner === null && currentTurn === 1))
                  ? 'bg-accent'
                  : 'bg-surface border-2 border-ink-strong'
              }`}
            />
            {result.winner === null
              ? `Player ${currentTurn}'s turn`
              : result.winner === 'draw'
                ? 'Draw'
                : `Player ${result.winner} won`}
          </span>
        </div>
      )}

      <div
        className="w-full bg-subtle border border-line-strong rounded-xl p-2.5 grid grid-cols-7 gap-1.5 sm:gap-2 select-none"
        onMouseLeave={() => setHoverCol(null)}
      >
        {board.map((row, r) =>
          row.map((cell, c) => {
            const isWin =
              result.line?.some(([wr, wc]) => wr === r && wc === c) ?? false;
            const isPreview = previewRow === r && hoverCol === c;
            const isLast = lastMove?.r === r && lastMove?.c === c;
            const isSolidDisc = isTwoPlayer ? cell === 1 : cell === playerDisc;
            const isAiLossWin = !isTwoPlayer && isWin && !isSolidDisc;

            return (
              <button
                key={`${r}-${c}`}
                type="button"
                disabled={result.winner !== null || isAiTurn || getDropRow(board, c) === -1}
                onMouseEnter={() => setHoverCol(c)}
                onClick={() => handleColClick(c)}
                aria-label={`Column ${c + 1}, Row ${r + 1}`}
                className={`aspect-square rounded-full flex items-center justify-center transition-all duration-150 ${
                  cell === 0
                    ? isPreview
                      ? 'bg-hover-strong border border-line-strong cursor-pointer'
                      : 'bg-surface border border-line cursor-pointer'
                    : isSolidDisc
                      ? `bg-accent text-accent-fg border border-transparent ${
                          isLast ? 'animate-card-enter' : ''
                        } ${isWin ? 'ring-2 ring-line-focus ring-offset-2 ring-offset-subtle' : ''}`
                      : `bg-surface border-[3px] border-ink-strong text-ink-strong ${
                          isLast ? 'animate-card-enter' : ''
                        } ${
                          isAiLossWin
                            ? 'bg-danger border-danger-icon text-danger-icon'
                            : isWin
                              ? 'ring-2 ring-line-focus ring-offset-2 ring-offset-subtle'
                              : ''
                        }`
                }`}
              >
                {cell !== 0 && !isSolidDisc && (
                  <span
                    className={`w-2.5 h-2.5 rounded-full ${
                      isAiLossWin ? 'bg-danger-icon' : 'bg-ink-strong'
                    }`}
                  />
                )}
              </button>
            );
          })
        )}
      </div>

      <GameEndModal
        open={endModalOpen && result.winner !== null}
        outcome={!isTwoPlayer && result.winner === aiDisc ? 'lost' : 'won'}
        title={modalTitle}
        metric={modalMetric}
        onClose={() => setEndModalOpen(false)}
        onRestart={() => startNewRound()}
      />
    </div>
  );
}
