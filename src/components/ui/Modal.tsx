import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { IconButton } from './IconButton';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: 'lg' | '2xl';
  children: ReactNode;
  footer?: ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'lg',
  children,
  footer,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        event.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  const widthClass = maxWidth === '2xl' ? 'max-w-2xl' : 'max-w-lg';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-backdrop backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      onClick={onClose}
    >
      <div
        className={`w-full ${widthClass} bg-surface border border-line rounded-xl p-6 text-ink-primary`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-line-subtle">
          <div className="min-w-0">
            <h2
              id="modal-title"
              className="font-display text-lg font-semibold tracking-tight text-ink-strong"
            >
              {title}
            </h2>
            {subtitle && (
              <p className="mt-1 text-xs text-ink-subtle">{subtitle}</p>
            )}
          </div>
          <IconButton
            variant="ghost"
            size="sm"
            label="Close dialog"
            onClick={onClose}
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </IconButton>
        </div>

        <div className="pt-5">{children}</div>

        {footer && (
          <div className="mt-6 pt-4 border-t border-line-subtle flex items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
