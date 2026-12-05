import type { ReactNode } from 'react';

export interface StatusBadgeProps {
  variant?: 'plain' | 'bordered';
  children: ReactNode;
  className?: string;
}

export function StatusBadge({
  variant = 'bordered',
  children,
  className = '',
}: StatusBadgeProps) {
  const styleClass =
    variant === 'bordered'
      ? 'bg-muted border border-line text-ink-secondary px-1.5 py-0.5 rounded-sm'
      : 'text-ink-subtle';

  return (
    <span
      className={`inline-flex items-center font-mono tabular-nums text-2xs leading-tight whitespace-nowrap shrink-0 ${styleClass} ${className}`}
    >
      {children}
    </span>
  );
}
