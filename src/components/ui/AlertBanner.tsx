import type { ReactNode } from 'react';
import { AlertCircle } from 'lucide-react';
import { Button } from './Button';

export interface AlertBannerProps {
  mode?: 'neutral' | 'danger' | 'retry';
  title?: string;
  children: ReactNode;
  onRetry?: () => void;
  retryLabel?: string;
  action?: ReactNode;
}

export function AlertBanner({
  mode = 'neutral',
  title,
  children,
  onRetry,
  retryLabel = 'Retry',
  action,
}: AlertBannerProps) {
  const containerClass =
    mode === 'danger'
      ? 'bg-danger border border-danger-line text-danger-ink'
      : mode === 'retry'
        ? 'bg-faint border border-line text-ink-primary'
        : 'bg-muted border border-line text-ink-secondary';

  return (
    <div
      className={`rounded-xl px-4 py-3 flex items-center justify-between gap-4 ${containerClass}`}
      role={mode === 'danger' ? 'alert' : 'status'}
    >
      <div className="flex items-start gap-3 min-w-0">
        {mode === 'danger' && (
          <AlertCircle
            className="h-4 w-4 text-danger-icon shrink-0 mt-0.5"
            strokeWidth={1.75}
          />
        )}
        <div className="min-w-0 text-sm">
          {title && (
            <p className="font-medium text-inherit">{title}</p>
          )}
          <div className={title ? 'mt-0.5 text-xs opacity-90' : 'text-sm'}>
            {children}
          </div>
        </div>
      </div>

      {mode === 'retry' && onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          {retryLabel}
        </Button>
      )}
      {action}
    </div>
  );
}
