import type { ButtonHTMLAttributes, ReactNode } from 'react';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger';
  size?: 'md' | 'sm';
  children: ReactNode;
}

const VARIANT_CLASSES: Record<NonNullable<ButtonProps['variant']>, string> = {
  primary: 'bg-accent text-accent-fg border border-transparent hover:bg-accent-hover',
  secondary: 'bg-surface text-ink-primary border border-line hover:bg-hover',
  outline: 'bg-transparent text-ink-secondary border border-line hover:bg-hover hover:text-ink-strong',
  danger: 'bg-danger-soft text-danger-ink border border-danger-line hover:bg-danger-hover',
};

const SIZE_CLASSES: Record<NonNullable<ButtonProps['size']>, string> = {
  md: 'h-9 px-4 text-sm rounded-xl',
  sm: 'h-8 px-3 text-xs rounded-lg',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 font-medium whitespace-nowrap shrink-0 transition-colors duration-150 disabled:opacity-45 disabled:pointer-events-none cursor-pointer touch-manipulation select-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}
