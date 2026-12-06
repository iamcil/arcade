import { useRef, useState } from 'react';
import { Bomb, Flag, X } from 'lucide-react';
import { getChordPreviewCoords } from '../../lib/minesweeper';
import type { CellState, GameStatus } from '../../types/game';

interface MinesweeperBoardProps {
  board: CellState[][];
  status: GameStatus;
  highlightChords: boolean;
  flagMode?: boolean;
  cursor: { row: number; col: number } | null;
  onCellPrimary: (row: number, col: number) => void;
  onCellFlag: (row: number, col: number) => void;
  onCellChord: (row: number, col: number) => void;
  onCursorChange: (row: number, col: number) => void;
}

function getNumberClass(num: number): string {
  switch (num) {
    case 1:
      return 'text-mine-1 font-medium';
    case 2:
      return 'text-mine-2 font-semibold';
    case 3:
      return 'text-mine-3 font-bold';
    case 4:
      return 'text-mine-4 font-bold';
    case 5:
      return 'text-mine-5 font-extrabold';
    case 6:
      return 'text-mine-6 font-extrabold';
    case 7:
      return 'text-mine-7 font-extrabold bg-danger-soft';
    case 8:
      return 'bg-danger text-danger-ink font-extrabold';
    default:
      return 'text-ink-primary';
  }
}

export function MinesweeperBoard({
  board,
  status,
  highlightChords,
  flagMode = false,
  cursor,
  onCellPrimary,
  onCellFlag,
  onCellChord,
  onCursorChange,
}: MinesweeperBoardProps) {
  const [chordOrigin, setChordOrigin] = useState<{ row: number; col: number } | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);

  const cols = board[0]?.length ?? 9;
  const isFinished = status === 'won' || status === 'lost';

  const cellSizeClass =
    cols <= 10
      ? 'w-8 h-8 sm:w-10 sm:h-10 text-sm sm:text-base'
      : cols <= 16
        ? 'w-[19px] h-[19px] sm:w-7 sm:h-7 text-[11px] sm:text-xs'
        : 'w-5 h-5 sm:w-6 sm:h-6 text-[10px] sm:text-xs';

  const iconSizeClass =
    cols <= 10 ? 'h-3.5 w-3.5 sm:h-4 sm:w-4' : 'h-2.5 w-2.5 sm:h-3.5 sm:w-3.5';

  const previewSet =
    highlightChords && chordOrigin && !isFinished
      ? getChordPreviewCoords(board, chordOrigin.row, chordOrigin.col)
      : new Set<string>();

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchStartPosRef.current = null;
  };

  return (
    <div className="w-full overflow-x-auto pb-1">
      <div
        className="mx-auto w-fit bg-surface border border-line rounded-xl p-2 sm:p-4 select-none"
        onMouseLeave={() => setChordOrigin(null)}
        onMouseUp={() => setChordOrigin(null)}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div
          className={cols <= 10 ? 'grid gap-1' : 'grid gap-[1px] sm:gap-1'}
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          role="grid"
          aria-label="Minesweeper board"
        >
          {board.map((row) =>
            row.map((cell) => {
              const isCursor =
                cursor?.row === cell.row && cursor?.col === cell.col;
              const isPreviewed = previewSet.has(`${cell.row},${cell.col}`);

              let cellStyle =
                'bg-subtle border border-line-strong hover:bg-hover-strong text-ink-primary';

              if (cell.isWrongFlag) {
                cellStyle =
                  'bg-danger-soft border border-danger-line text-danger-muted';
              } else if (cell.isExploded) {
                cellStyle =
                  'bg-danger border border-danger-line text-danger-icon';
              } else if (cell.isRevealed && cell.isMine) {
                cellStyle =
                  'bg-subtle border border-line text-ink-strong';
              } else if (cell.isRevealed) {
                cellStyle =
                  cell.adjacentMines >= 7
                    ? `border border-danger-line ${getNumberClass(cell.adjacentMines)}`
                    : `bg-canvas border border-line-subtle ${getNumberClass(cell.adjacentMines)}`;
              } else if (cell.isFlagged) {
                cellStyle =
                  'bg-surface border border-line-strong text-ink-strong hover:bg-hover';
              } else if (isPreviewed) {
                cellStyle =
                  'bg-hover-strong border border-line-focus scale-[0.95] text-ink-primary';
              }

              const ariaLabelParts = [`Row ${cell.row + 1} Column ${cell.col + 1}`];
              if (cell.isRevealed) {
                ariaLabelParts.push(
                  cell.isMine
                    ? 'Mine'
                    : cell.adjacentMines === 0
                      ? 'Empty'
                      : `${cell.adjacentMines} adjacent mines`
                );
              } else if (cell.isFlagged) {
                ariaLabelParts.push('Flagged');
              } else {
                ariaLabelParts.push('Covered');
              }

              return (
                <button
                  key={`${cell.row}-${cell.col}`}
                  type="button"
                  role="gridcell"
                  aria-label={ariaLabelParts.join(', ')}
                  disabled={isFinished && !cell.isRevealed}
                  onTouchStart={(e) => {
                    if (isFinished || cell.isRevealed || flagMode) return;
                    longPressTriggeredRef.current = false;
                    clearLongPress();
                    const touch = e.touches[0];
                    touchStartPosRef.current = touch
                      ? { x: touch.clientX, y: touch.clientY }
                      : null;
                    longPressTimerRef.current = window.setTimeout(() => {
                      longPressTriggeredRef.current = true;
                      onCellFlag(cell.row, cell.col);
                    }, 360);
                  }}
                  onTouchMove={(e) => {
                    const start = touchStartPosRef.current;
                    const touch = e.touches[0];
                    if (!start || !touch) {
                      clearLongPress();
                      return;
                    }
                    if (Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > 8) {
                      clearLongPress();
                    }
                  }}
                  onTouchEnd={clearLongPress}
                  onTouchCancel={clearLongPress}
                  onMouseDown={(e) => {
                    onCursorChange(cell.row, cell.col);
                    if (isFinished) return;
                    if (e.button === 1) {
                      e.preventDefault();
                      setChordOrigin({ row: cell.row, col: cell.col });
                    } else if (e.button === 0 && cell.isRevealed && cell.adjacentMines > 0) {
                      setChordOrigin({ row: cell.row, col: cell.col });
                    }
                  }}
                  onMouseUp={(e) => {
                    if (isFinished) return;
                    if (e.button === 1) {
                      e.preventDefault();
                      onCellChord(cell.row, cell.col);
                      setChordOrigin(null);
                    }
                  }}
                  onClick={() => {
                    if (longPressTriggeredRef.current) {
                      longPressTriggeredRef.current = false;
                      return;
                    }
                    if (isFinished) return;
                    onCursorChange(cell.row, cell.col);
                    if (cell.isRevealed) {
                      onCellChord(cell.row, cell.col);
                    } else if (flagMode) {
                      onCellFlag(cell.row, cell.col);
                    } else {
                      onCellPrimary(cell.row, cell.col);
                    }
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    if (isFinished) return;
                    onCursorChange(cell.row, cell.col);
                    if (!cell.isRevealed) {
                      onCellFlag(cell.row, cell.col);
                    }
                  }}
                  className={`${cellSizeClass} rounded-[4px] sm:rounded-md font-mono tabular-nums inline-flex items-center justify-center transition-transform duration-100 select-none touch-manipulation cursor-pointer disabled:cursor-default ${cellStyle} ${
                    isCursor ? 'ring-2 ring-line-focus ring-offset-1 ring-offset-canvas z-10' : ''
                  }`}
                >
                  {cell.isWrongFlag ? (
                    <X className={iconSizeClass} strokeWidth={2} />
                  ) : cell.isRevealed && cell.isMine ? (
                    <Bomb className={iconSizeClass} strokeWidth={1.75} />
                  ) : cell.isRevealed ? (
                    cell.adjacentMines > 0 ? (
                      <span>{cell.adjacentMines}</span>
                    ) : null
                  ) : cell.isFlagged ? (
                    <Flag className={iconSizeClass} strokeWidth={1.75} />
                  ) : null}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
