import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eraser, Pause, Pencil, Play, RotateCcw, Timer } from 'lucide-react';
import { loadGameSession, saveGameSession } from '../../lib/gameSessions';
import { playFlagSound, playRevealSound, playWinSound } from '../../lib/sound';
import {
  generateSudoku,
  getSudokuConflicts,
  isSudokuComplete,
  type SudokuDifficulty,
  type SudokuGrid,
} from '../../lib/sudoku';
import { IconButton } from '../ui/IconButton';
import { SelectDropdown, type SelectOption } from '../ui/SelectDropdown';
import { GameEndModal } from './GameEndModal';
import { formatTimeShort } from './MinesweeperGame';

interface SudokuGameProps {
  hideStats: boolean;
  fullscreen: boolean;
}

type NotesGrid = Set<number>[][];

interface SudokuSession {
  difficulty: SudokuDifficulty;
  puzzle: SudokuGrid;
  board: SudokuGrid;
  notes: number[][][];
  elapsedMs: number;
  solved: boolean;
  paused: boolean;
}

function createEmptyNotes(): NotesGrid {
  return Array.from({ length: 9 }, () =>
    Array.from({ length: 9 }, () => new Set<number>())
  );
}

function serializeNotes(notes: NotesGrid): number[][][] {
  return notes.map((row) => row.map((set) => Array.from(set)));
}

function deserializeNotes(raw?: number[][][]): NotesGrid {
  if (!raw || raw.length !== 9) return createEmptyNotes();
  return raw.map((row) => row.map((arr) => new Set(arr)));
}

export function SudokuGame({ hideStats, fullscreen }: SudokuGameProps) {
  const saved = useRef(loadGameSession<SudokuSession>('sudoku')).current;

  const [difficulty, setDifficulty] = useState<SudokuDifficulty>(
    saved?.difficulty ?? 'easy'
  );
  const [puzzle, setPuzzle] = useState<SudokuGrid>(() => {
    if (saved?.puzzle?.length === 9) return saved.puzzle;
    return generateSudoku('easy').puzzle;
  });
  const [board, setBoard] = useState<SudokuGrid>(() => {
    if (saved?.board?.length === 9) return saved.board;
    return puzzle.map((r) => [...r]);
  });
  const [notes, setNotes] = useState<NotesGrid>(() =>
    deserializeNotes(saved?.notes)
  );
  const [selected, setSelected] = useState<{ row: number; col: number } | null>({
    row: 0,
    col: 0,
  });
  const [notesMode, setNotesMode] = useState(false);
  const [elapsedMs, setElapsedMs] = useState<number>(saved?.elapsedMs ?? 0);
  const [solved, setSolved] = useState<boolean>(saved?.solved ?? false);
  const [paused, setPaused] = useState<boolean>(
    saved && !saved.solved && saved.elapsedMs > 0 ? true : false
  );
  const [endModalOpen, setEndModalOpen] = useState<boolean>(saved?.solved ?? false);

  const latestRef = useRef({
    difficulty,
    puzzle,
    board,
    notes,
    elapsedMs,
    solved,
    paused,
  });
  latestRef.current = {
    difficulty,
    puzzle,
    board,
    notes,
    elapsedMs,
    solved,
    paused,
  };

  useEffect(() => {
    saveGameSession<SudokuSession>('sudoku', {
      difficulty,
      puzzle,
      board,
      notes: serializeNotes(notes),
      elapsedMs,
      solved,
      paused,
    });
  }, [difficulty, puzzle, board, notes, elapsedMs, solved, paused]);

  useEffect(() => {
    return () => {
      const cur = latestRef.current;
      saveGameSession<SudokuSession>('sudoku', {
        difficulty: cur.difficulty,
        puzzle: cur.puzzle,
        board: cur.board,
        notes: serializeNotes(cur.notes),
        elapsedMs: cur.elapsedMs,
        solved: cur.solved,
        paused: !cur.solved && cur.elapsedMs > 0 ? true : cur.paused,
      });
    };
  }, []);

  const startNewPuzzle = useCallback((diff: SudokuDifficulty) => {
    const generated = generateSudoku(diff);
    setDifficulty(diff);
    setPuzzle(generated.puzzle);
    setBoard(generated.puzzle.map((r) => [...r]));
    setNotes(createEmptyNotes());
    setSelected({ row: 0, col: 0 });
    setElapsedMs(0);
    setPaused(false);
    setSolved(false);
    setEndModalOpen(false);
  }, []);

  useEffect(() => {
    if (solved || paused) return;
    const interval = window.setInterval(() => {
      setElapsedMs((prev) => prev + 1000);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [solved, paused]);

  const conflicts = useMemo(() => getSudokuConflicts(board), [board]);

  const handleInputDigit = useCallback(
    (digit: number) => {
      if (solved || paused || !selected) return;
      const { row, col } = selected;
      if (puzzle[row][col] !== 0) return;

      if (notesMode) {
        setNotes((prev) => {
          const next = prev.map((r) => r.map((s) => new Set(s)));
          if (digit === 0) {
            next[row][col].clear();
          } else if (next[row][col].has(digit)) {
            next[row][col].delete(digit);
          } else {
            next[row][col].add(digit);
          }
          return next;
        });
        playFlagSound(true);
        return;
      }

      const nextBoard = board.map((r) => [...r]);
      nextBoard[row][col] = digit;
      setBoard(nextBoard);

      if (digit !== 0) {
        setNotes((prev) => {
          const next = prev.map((r) => r.map((s) => new Set(s)));
          next[row][col].clear();
          return next;
        });
      }

      if (isSudokuComplete(nextBoard)) {
        setSolved(true);
        setEndModalOpen(true);
        playWinSound();
      } else {
        playRevealSound(false);
      }
    },
    [board, notesMode, paused, puzzle, selected, solved]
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
        if (!solved) {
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
        if (solved) {
          event.preventDefault();
          startNewPuzzle(difficulty);
          return;
        }
      }

      if (paused) return;

      if (event.key >= '1' && event.key <= '9') {
        event.preventDefault();
        handleInputDigit(Number(event.key));
        return;
      }

      if (event.key === 'Backspace' || event.key === 'Delete' || event.key === '0') {
        event.preventDefault();
        handleInputDigit(0);
        return;
      }

      if (event.key.toLowerCase() === 'n') {
        event.preventDefault();
        setNotesMode((prev) => !prev);
        return;
      }

      const move: Record<string, [number, number]> = {
        ArrowUp: [-1, 0],
        ArrowDown: [1, 0],
        ArrowLeft: [0, -1],
        ArrowRight: [0, 1],
      };

      if (event.key in move) {
        event.preventDefault();
        const [dr, dc] = move[event.key];
        setSelected((prev) => {
          const base = prev ?? { row: 0, col: 0 };
          return {
            row: (base.row + dr + 9) % 9,
            col: (base.col + dc + 9) % 9,
          };
        });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [difficulty, endModalOpen, handleInputDigit, paused, solved, startNewPuzzle]);

  const selectedValue =
    selected && board[selected.row][selected.col] !== 0
      ? board[selected.row][selected.col]
      : null;

  const difficultyOptions: SelectOption<SudokuDifficulty>[] = [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' },
  ];

  return (
    <div className="w-full flex flex-col items-center gap-4">
      {!fullscreen && (
        <div className="w-full flex items-center justify-between gap-3">
          {!hideStats ? (
            <div className="flex items-center gap-1.5 text-ink-strong">
              <Timer className="h-4 w-4 text-ink-subtle" strokeWidth={1.75} />
              <span className="font-mono tabular-nums text-base font-semibold">
                {formatTimeShort(elapsedMs)}
              </span>
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <SelectDropdown
              value={difficulty}
              options={difficultyOptions}
              onChange={startNewPuzzle}
              ariaLabel="Select Sudoku difficulty"
              className="w-28"
            />

            <IconButton
              variant="outline"
              size="lg"
              label={paused ? 'Resume' : 'Pause'}
              disabled={solved}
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
              size="lg"
              label="New puzzle"
              onClick={() => startNewPuzzle(difficulty)}
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
          </div>
        </div>
      )}

      <div className="w-full flex flex-col md:flex-row items-center justify-center gap-3 md:gap-5">
        <div className="relative w-full max-w-[320px] sm:max-w-[360px] aspect-square bg-surface border border-line-strong rounded-lg overflow-hidden grid grid-cols-9 grid-rows-9 select-none">
          {board.map((row, r) =>
            row.map((val, c) => {
              const isGiven = puzzle[r][c] !== 0;
              const isSelected = selected?.row === r && selected?.col === c;
              const isSameUnit =
                selected &&
                (selected.row === r ||
                  selected.col === c ||
                  (Math.floor(selected.row / 3) === Math.floor(r / 3) &&
                    Math.floor(selected.col / 3) === Math.floor(c / 3)));
              const isSameNumber = selectedValue !== null && val === selectedValue;
              const hasConflict = conflicts[r][c];
              const cellNotes = notes[r][c];

              const borderClasses = [
                c === 2 || c === 5
                  ? 'border-r border-r-ink-faint'
                  : c < 8
                    ? 'border-r border-r-line-subtle'
                    : '',
                r === 2 || r === 5
                  ? 'border-b border-b-ink-faint'
                  : r < 8
                    ? 'border-b border-b-line-subtle'
                    : '',
              ].join(' ');

              let bgClass = 'bg-surface';
              if (hasConflict) {
                bgClass = 'bg-danger text-danger-ink';
              } else if (isSelected) {
                bgClass = 'bg-accent text-accent-fg';
              } else if (isSameNumber) {
                bgClass = 'bg-hover-strong';
              } else if (isSameUnit) {
                bgClass = 'bg-subtle';
              }

              const textColorClass = hasConflict
                ? 'text-danger-ink'
                : isSelected
                  ? 'text-accent-fg'
                  : isGiven
                    ? 'text-ink-strong font-bold'
                    : 'text-ink-muted font-medium';

              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  onClick={() => setSelected({ row: r, col: c })}
                  className={`relative flex items-center justify-center font-mono tabular-nums text-base sm:text-lg transition-colors duration-75 cursor-pointer focus:outline-none ${borderClasses} ${bgClass} ${textColorClass}`}
                >
                  {val !== 0 ? (
                    <span>{val}</span>
                  ) : cellNotes.size > 0 ? (
                    <div className="grid grid-cols-3 grid-rows-3 w-full h-full p-0.5 text-[9px] leading-none text-ink-subtle">
                      {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                        <span key={n} className="flex items-center justify-center">
                          {cellNotes.has(n) ? n : ''}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </button>
              );
            })
          )}

          {paused && (
            <div className="absolute inset-0 bg-surface-glass backdrop-blur-xs flex items-center justify-center z-10">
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

        <div className="w-full max-w-[340px] md:w-44 flex flex-col gap-2.5">
          <div className="grid grid-cols-5 md:grid-cols-3 gap-2">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((digit) => (
              <button
                key={digit}
                type="button"
                onClick={() => handleInputDigit(digit)}
                className="h-10 rounded-lg bg-surface border border-line hover:bg-hover hover:border-line-strong font-mono tabular-nums text-base font-semibold text-ink-strong transition-colors cursor-pointer"
              >
                {digit}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <IconButton
              variant={notesMode ? 'solid' : 'outline'}
              size="lg"
              label={notesMode ? 'Disable pencil notes' : 'Enable pencil notes'}
              onClick={() => setNotesMode((prev) => !prev)}
              className="w-full h-10"
            >
              <Pencil className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
            <IconButton
              variant="outline"
              size="lg"
              label="Erase cell"
              onClick={() => handleInputDigit(0)}
              className="w-full h-10"
            >
              <Eraser className="h-4 w-4" strokeWidth={1.75} />
            </IconButton>
          </div>
        </div>
      </div>

      <GameEndModal
        open={endModalOpen && solved}
        outcome="won"
        title="Solved"
        metric={formatTimeShort(elapsedMs)}
        onClose={() => setEndModalOpen(false)}
        onRestart={() => startNewPuzzle(difficulty)}
      />
    </div>
  );
}
