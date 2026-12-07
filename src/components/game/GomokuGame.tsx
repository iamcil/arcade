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

interface GomokuGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

const SIZE = 15;
type Stone = 0 | 1 | 2; // 0 = empty, 1 = black, 2 = white
type GameMode = 'easy' | 'medium' | 'hard' | '2p';

function normalizeLevel(value: unknown): GameMode {
  if (value === 'easy' || value === 'medium' || value === 'hard' || value === '2p') {
    return value;
  }
  if (value === 'smart') return 'medium';
  return 'hard';
}

interface GomokuSession {
  board: Stone[][];
  difficulty: GameMode;
  playerStone: 1 | 2;
  lastMove: { r: number; c: number } | null;
  wins: number;
  draws: number;
  losses: number;
  p1Wins?: number;
  p2Draws?: number;
  p2Wins?: number;
}

function createEmptyBoard(): Stone[][] {
  return Array.from({ length: SIZE }, () => Array<Stone>(SIZE).fill(0));
}

function checkWinner(board: Stone[][]): {
  winner: 1 | 2 | 'draw' | null;
  line: Array<[number, number]> | null;
} {
  const dirs: Array<[number, number]> = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];

  let hasEmpty = false;
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const p = board[r][c];
      if (p === 0) {
        hasEmpty = true;
        continue;
      }
      for (const [dr, dc] of dirs) {
        const line: Array<[number, number]> = [[r, c]];
        for (let k = 1; k < 5; k++) {
          const nr = r + dr * k;
          const nc = c + dc * k;
          if (nr < 0 || nr >= SIZE || nc < 0 || nc >= SIZE || board[nr][nc] !== p) {
            break;
          }
          line.push([nr, nc]);
        }
        if (line.length === 5) {
          return { winner: p, line };
        }
      }
    }
  }

  return { winner: hasEmpty ? null : 'draw', line: null };
}

function evaluatePointForPlayer(
  board: Stone[][],
  r: number,
  c: number,
  player: 1 | 2
): number {
  const dirs: Array<[number, number]> = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ];
  let total = 0;
  let openThrees = 0;
  let fours = 0;

  for (const [dr, dc] of dirs) {
    let count = 1;
    let openEnds = 0;

    let rr = r + dr;
    let cc = c + dc;
    while (rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE && board[rr][cc] === player) {
      count++;
      rr += dr;
      cc += dc;
    }
    if (rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE && board[rr][cc] === 0) {
      openEnds++;
    }

    rr = r - dr;
    cc = c - dc;
    while (rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE && board[rr][cc] === player) {
      count++;
      rr -= dr;
      cc -= dc;
    }
    if (rr >= 0 && rr < SIZE && cc >= 0 && cc < SIZE && board[rr][cc] === 0) {
      openEnds++;
    }

    if (count >= 5) {
      total += 1000000;
    } else if (count === 4) {
      if (openEnds === 2) total += 120000;
      else if (openEnds === 1) {
        total += 18000;
        fours++;
      }
    } else if (count === 3) {
      if (openEnds === 2) {
        total += 10000;
        openThrees++;
      } else if (openEnds === 1) {
        total += 900;
      }
    } else if (count === 2) {
      if (openEnds === 2) total += 500;
      else if (openEnds === 1) total += 90;
    } else if (openEnds === 2) {
      total += 20;
    }
  }

  if (fours >= 1 && openThrees >= 1) total += 60000;
  if (openThrees >= 2) total += 35000;

  // Mild center preference
  const centerBias = 14 - (Math.abs(r - 7) + Math.abs(c - 7));
  return total + centerBias;
}

function getCandidateMoves(board: Stone[][]): Array<[number, number]> {
  const candidates: Array<[number, number]> = [];
  let anyStone = false;

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board[r][c] !== 0) {
        anyStone = true;
        continue;
      }
      let near = false;
      for (let dr = -2; dr <= 2 && !near; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && board[nr][nc] !== 0) {
            near = true;
            break;
          }
        }
      }
      if (near) candidates.push([r, c]);
    }
  }

  if (!anyStone) return [[7, 7]];
  return candidates;
}

function pickGomokuMove(
  board: Stone[][],
  aiStone: 1 | 2,
  difficulty: Exclude<GameMode, '2p'>
): [number, number] | null {
  const humanStone: 1 | 2 = aiStone === 1 ? 2 : 1;
  const candidates = getCandidateMoves(board);
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  const scored = candidates
    .map(([r, c]) => {
      const off = evaluatePointForPlayer(board, r, c, aiStone);
      const def = evaluatePointForPlayer(board, r, c, humanStone);
      // Slight offense priority on equal tactical threat
      const score = off >= 1000000 ? off * 2 : off + def * 0.92;
      return { r, c, off, def, score };
    })
    .sort((a, b) => b.score - a.score);

  // Instant win
  if (scored[0].off >= 1000000) return [scored[0].r, scored[0].c];

  if (difficulty === 'easy') {
    const urgentBlock = scored.find((m) => m.def >= 1000000);
    if (urgentBlock && Math.random() < 0.35) {
      return [urgentBlock.r, urgentBlock.c];
    }
    const easyPool = scored.slice(0, Math.min(12, scored.length));
    const pick = easyPool[Math.floor(Math.random() * easyPool.length)];
    return [pick.r, pick.c];
  }

  // Must-block 5 on Medium and Hard
  const urgentBlock = scored.find((m) => m.def >= 1000000);
  if (urgentBlock) return [urgentBlock.r, urgentBlock.c];

  if (difficulty === 'medium') {
    const topPool = scored.slice(0, Math.min(3, scored.length));
    if (Math.random() < 0.75 || topPool[0].score > topPool[1].score * 1.4) {
      return [topPool[0].r, topPool[0].c];
    }
    const pick = topPool[Math.floor(Math.random() * topPool.length)];
    return [pick.r, pick.c];
  }

  // Hard mode: 2-ply lookahead over top 8 candidates
  const topCandidates = scored.slice(0, Math.min(8, scored.length));
  let bestMove = topCandidates[0];
  let bestNet = -Infinity;

  for (const cand of topCandidates) {
    board[cand.r][cand.c] = aiStone;
    const replies = getCandidateMoves(board);
    let maxReplyDanger = 0;
    for (const [rr, rc] of replies) {
      const hThreat = evaluatePointForPlayer(board, rr, rc, humanStone);
      if (hThreat > maxReplyDanger) maxReplyDanger = hThreat;
    }
    board[cand.r][cand.c] = 0;

    const net = cand.score - maxReplyDanger * 0.72;
    if (net > bestNet) {
      bestNet = net;
      bestMove = cand;
    }
  }

  return [bestMove.r, bestMove.c];
}

const STAR_POINTS: Array<[number, number]> = [
  [3, 3],
  [3, 11],
  [7, 7],
  [11, 3],
  [11, 11],
];

export function GomokuGame({ hideStats, fullscreen }: GomokuGameProps) {
  const saved = useRef(loadGameSession<GomokuSession>('gomoku')).current;

  const [difficulty, setDifficulty] = useState<GameMode>(() =>
    normalizeLevel(saved?.difficulty)
  );
  const [playerStone, setPlayerStone] = useState<1 | 2>(saved?.playerStone ?? 1);
  const [board, setBoard] = useState<Stone[][]>(() =>
    saved?.board?.length === SIZE && saved.board[0]?.length === SIZE
      ? saved.board
      : createEmptyBoard()
  );
  const [lastMove, setLastMove] = useState<{ r: number; c: number } | null>(
    saved?.lastMove ?? null
  );
  const [wins, setWins] = useState<number>(saved?.wins ?? 0);
  const [draws, setDraws] = useState<number>(saved?.draws ?? 0);
  const [losses, setLosses] = useState<number>(saved?.losses ?? 0);
  const [p1Wins, setP1Wins] = useState<number>(saved?.p1Wins ?? 0);
  const [p2Draws, setP2Draws] = useState<number>(saved?.p2Draws ?? 0);
  const [p2Wins, setP2Wins] = useState<number>(saved?.p2Wins ?? 0);
  const [hoverCell, setHoverCell] = useState<{ r: number; c: number } | null>(null);

  const result = checkWinner(board);
  const [endModalOpen, setEndModalOpen] = useState<boolean>(result.winner !== null);

  const isTwoPlayer = difficulty === '2p';
  const aiStone: 1 | 2 = playerStone === 1 ? 2 : 1;
  const count1 = board.flat().filter((v) => v === 1).length;
  const count2 = board.flat().filter((v) => v === 2).length;
  const currentTurn: 1 | 2 = count1 === count2 ? 1 : 2;
  const isAiTurn = !isTwoPlayer && result.winner === null && currentTurn === aiStone;
  const activeHoverStone: 1 | 2 = isTwoPlayer ? currentTurn : playerStone;

  const latestRef = useRef<GomokuSession>({
    board,
    difficulty,
    playerStone,
    lastMove,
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
    playerStone,
    lastMove,
    wins,
    draws,
    losses,
    p1Wins,
    p2Draws,
    p2Wins,
  };

  useEffect(() => {
    saveGameSession('gomoku', latestRef.current);
  }, [board, difficulty, playerStone, lastMove, wins, draws, losses, p1Wins, p2Draws, p2Wins]);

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

      if (winner === playerStone) {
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
    [isTwoPlayer, playerStone]
  );

  useEffect(() => {
    if (difficulty === '2p' || !isAiTurn) return;
    const timer = window.setTimeout(() => {
      const copy = board.map((r) => [...r]);
      const move = pickGomokuMove(copy, aiStone, difficulty);
      if (!move) return;
      const [mr, mc] = move;
      copy[mr][mc] = aiStone;
      setBoard(copy);
      setLastMove({ r: mr, c: mc });

      const nextResult = checkWinner(copy);
      if (nextResult.winner) {
        finishMatch(nextResult.winner);
      } else {
        playRevealSound(false);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [aiStone, board, difficulty, finishMatch, isAiTurn]);

  const startNewRound = useCallback(
    (nextPlayerStone = playerStone, nextDiff = difficulty) => {
      setPlayerStone(nextPlayerStone);
      setDifficulty(nextDiff);
      setBoard(createEmptyBoard());
      setLastMove(null);
      setEndModalOpen(false);
    },
    [difficulty, playerStone]
  );

  const handleIntersectionClick = useCallback(
    (r: number, c: number) => {
      if (result.winner !== null || isAiTurn || board[r][c] !== 0) return;
      const stone = isTwoPlayer ? currentTurn : playerStone;
      const next = board.map((row) => [...row]);
      next[r][c] = stone;
      setBoard(next);
      setLastMove({ r, c });

      const nextResult = checkWinner(next);
      if (nextResult.winner) {
        finishMatch(nextResult.winner);
      } else {
        playRevealSound(stone === 1);
      }
    },
    [board, currentTurn, finishMatch, isAiTurn, isTwoPlayer, playerStone, result.winner]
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

  const pad = 20;
  const cellPx = 28;
  const vb = pad * 2 + (SIZE - 1) * cellPx;

  const difficultyOptions: SelectOption<GameMode>[] = [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' },
    { value: '2p', label: '2 Players' },
  ];

  const modalTitle = isTwoPlayer
    ? result.winner === 1
      ? 'Black Won'
      : result.winner === 2
        ? 'White Won'
        : 'Draw'
    : result.winner === playerStone
      ? 'You Won'
      : result.winner === 'draw'
        ? 'Draw'
        : 'AI Won';

  const modalMetric = isTwoPlayer
    ? `${p1Wins}B · ${p2Draws}D · ${p2Wins}W`
    : `${wins}W · ${draws}D · ${losses}L`;

  return (
    <div className="w-full max-w-[430px] flex flex-col items-center gap-4">
      {!fullscreen && (
        <div className="w-full flex items-center justify-between gap-2">
          {!hideStats ? (
            isTwoPlayer ? (
              <div className="flex items-center gap-2.5 font-mono tabular-nums text-xs font-semibold">
                <span className="text-ink-strong">{p1Wins}B</span>
                <span className="text-ink-subtle">{p2Draws}D</span>
                <span className="text-ink-muted">{p2Wins}W</span>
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
              onChange={(nextDiff) => startNewRound(playerStone, nextDiff)}
              ariaLabel="Select Gomoku mode or AI difficulty"
              className="w-28 sm:w-32"
            />

            {!isTwoPlayer && (
              <button
                type="button"
                onClick={() => startNewRound(playerStone === 1 ? 2 : 1, difficulty)}
                aria-label={`Play as ${playerStone === 1 ? 'White' : 'Black'}`}
                title={`Playing ${playerStone === 1 ? 'Black (1st)' : 'White (2nd)'}`}
                className="h-9 w-9 rounded-lg border border-line bg-surface hover:bg-hover hover:border-line-strong flex items-center justify-center transition-colors cursor-pointer"
              >
                <span
                  className={`w-4 h-4 rounded-full border ${
                    playerStone === 1
                      ? 'bg-neutral-900 border-neutral-500'
                      : 'bg-white border-neutral-800'
                  }`}
                />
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
              className={`w-3 h-3 rounded-full border ${
                (result.winner === 1 || (result.winner === null && currentTurn === 1))
                  ? 'bg-neutral-900 border-neutral-500'
                  : 'bg-white border-neutral-800'
              }`}
            />
            {result.winner === null
              ? `${currentTurn === 1 ? 'Black' : 'White'}'s turn`
              : result.winner === 'draw'
                ? 'Draw'
                : `${result.winner === 1 ? 'Black' : 'White'} won`}
          </span>
        </div>
      )}

      <div
        className="w-full aspect-square bg-subtle border border-line-strong rounded-xl overflow-hidden select-none"
        onMouseLeave={() => setHoverCell(null)}
      >
        <svg viewBox={`0 0 ${vb} ${vb}`} className="w-full h-full block">
          {/* 15x15 Goban lines */}
          {Array.from({ length: SIZE }, (_, i) => {
            const pos = pad + i * cellPx;
            const end = pad + (SIZE - 1) * cellPx;
            return (
              <g key={i} className="pointer-events-none">
                <line
                  x1={pad}
                  y1={pos}
                  x2={end}
                  y2={pos}
                  stroke="currentColor"
                  className="text-line-strong"
                  strokeWidth="1"
                />
                <line
                  x1={pos}
                  y1={pad}
                  x2={pos}
                  y2={end}
                  stroke="currentColor"
                  className="text-line-strong"
                  strokeWidth="1"
                />
              </g>
            );
          })}

          {/* Star points */}
          {STAR_POINTS.map(([r, c]) => (
            <circle
              key={`star-${r}-${c}`}
              cx={pad + c * cellPx}
              cy={pad + r * cellPx}
              r={2.5}
              fill="currentColor"
              className="text-ink-subtle pointer-events-none"
            />
          ))}

          {/* Intersections & Stones */}
          {board.map((row, r) =>
            row.map((stone, c) => {
              const cx = pad + c * cellPx;
              const cy = pad + r * cellPx;
              const isHover =
                hoverCell?.r === r &&
                hoverCell?.c === c &&
                stone === 0 &&
                result.winner === null &&
                !isAiTurn;
              const isLast = lastMove?.r === r && lastMove?.c === c;
              const isWin =
                result.line?.some(([wr, wc]) => wr === r && wc === c) ?? false;

              return (
                <g key={`${r}-${c}`}>
                  {isHover && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={10}
                      fill={activeHoverStone === 1 ? '#171717' : '#ffffff'}
                      stroke={activeHoverStone === 1 ? '#525252' : '#171717'}
                      strokeWidth="1.25"
                      opacity={0.45}
                      className="pointer-events-none"
                    />
                  )}

                  {stone !== 0 && (
                    <>
                      <circle
                        cx={cx}
                        cy={cy}
                        r={11.5}
                        fill={stone === 1 ? '#171717' : '#ffffff'}
                        stroke={
                          isWin
                            ? isTwoPlayer
                              ? 'var(--border-focus)'
                              : 'var(--danger-icon)'
                            : stone === 1
                              ? '#525252'
                              : '#171717'
                        }
                        strokeWidth={isWin ? '2.25' : '1.5'}
                        className="pointer-events-none"
                      />
                      {isLast && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={2.5}
                          fill={stone === 1 ? '#ffffff' : '#171717'}
                          className="pointer-events-none"
                        />
                      )}
                    </>
                  )}

                  <circle
                    cx={cx}
                    cy={cy}
                    r={13}
                    fill="transparent"
                    className={
                      stone === 0 && result.winner === null && !isAiTurn
                        ? 'cursor-pointer touch-manipulation'
                        : 'cursor-default touch-manipulation'
                    }
                    onMouseEnter={() => setHoverCell({ r, c })}
                    onClick={() => handleIntersectionClick(r, c)}
                  />
                </g>
              );
            })
          )}
        </svg>
      </div>

      <GameEndModal
        open={endModalOpen && result.winner !== null}
        outcome={!isTwoPlayer && result.winner === aiStone ? 'lost' : 'won'}
        title={modalTitle}
        metric={modalMetric}
        onClose={() => setEndModalOpen(false)}
        onRestart={() => startNewRound()}
      />
    </div>
  );
}
