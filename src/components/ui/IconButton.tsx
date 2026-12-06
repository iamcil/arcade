import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'outline' | 'surface' | 'ghost' | 'solid';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  label: string;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<NonNullable<IconButtonProps['variant']>, string> = {
  outline: 'bg-transparent text-ink-secondary border border-line hover:bg-hover hover:text-ink-strong',
  surface: 'bg-surface text-ink-secondary border border-line hover:bg-hover hover:text-ink-strong',
  ghost: 'bg-transparent text-ink-muted border border-transparent hover:bg-hover hover:text-ink-strong',
  solid: 'bg-accent text-accent-fg border border-transparent hover:bg-accent-hover',
};

const SIZE_CLASSES: Record<NonNullable<IconButtonProps['size']>, string> = {
  xs: 'h-6 w-6 rounded-md',
  sm: 'h-7 w-7 rounded-md',
  md: 'h-8 w-8 rounded-lg',
  lg: 'h-9 w-9 rounded-lg',
};

export function IconButton({
  variant = 'outline',
  size = 'md',
  label,
  className = '',
  type = 'button',
  children,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center shrink-0 transition-colors duration-150 disabled:opacity-40 disabled:pointer-events-none cursor-pointer touch-manipulation select-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
