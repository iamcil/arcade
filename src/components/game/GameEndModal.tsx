import { useEffect } from 'react';
import { RotateCcw, X } from 'lucide-react';
import { IconButton } from '../ui/IconButton';

interface GameEndModalProps {
  open: boolean;
  outcome: 'won' | 'lost';
  title: string;
  metric?: string;
  onClose: () => void;
  onRestart: () => void;
}

export function GameEndModal({
  open,
  outcome,
  title,
  metric,
  onClose,
  onRestart,
}: GameEndModalProps) {
  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        onClose();
      } else if (event.key === ' ') {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        onRestart();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, onClose, onRestart]);

  if (!open) return null;

  const isLoss = outcome === 'lost';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-backdrop backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="game-end-title"
    >
      <div
        className={`w-full max-w-xs rounded-xl border p-6 text-center space-y-5 ${
          isLoss
            ? 'bg-surface border-danger-line'
            : 'bg-surface border-line'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="w-7" aria-hidden="true" />
          <h2
            id="game-end-title"
            className={`font-display text-xl font-bold tracking-tight ${
              isLoss ? 'text-danger-icon' : 'text-ink-strong'
            }`}
          >
            {title}
          </h2>
          <IconButton
            variant="ghost"
            size="sm"
            label="Close"
            onClick={onClose}
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </IconButton>
        </div>

        {metric && (
          <div className="font-mono tabular-nums text-2xl font-semibold text-ink-strong">
            {metric}
          </div>
        )}

        <div className="flex items-center justify-center gap-3 pt-1">
          <IconButton
            variant="outline"
            size="lg"
            label="Close (Esc)"
            onClick={onClose}
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </IconButton>
          <IconButton
            variant="solid"
            size="lg"
            label="Restart (Space)"
            onClick={onRestart}
          >
            <RotateCcw className="h-4 w-4" strokeWidth={1.75} />
          </IconButton>
        </div>
      </div>
    </div>
  );
}
