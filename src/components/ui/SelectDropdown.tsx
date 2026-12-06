import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  meta?: string;
  group?: string;
}

export interface SelectDropdownProps<T extends string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
  align?: 'left' | 'right';
  menuClassName?: string;
}

export function SelectDropdown<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  className = '',
  align = 'right',
  menuClassName = '',
}: SelectDropdownProps<T>) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((opt) => opt.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [open]);

  const hasGroups = options.some((opt) => Boolean(opt.group));

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen((prev) => !prev)}
        className="h-9 px-2.5 sm:px-3 w-full inline-flex items-center justify-between gap-2 sm:gap-3 rounded-lg bg-surface border border-line hover:border-line-strong text-sm text-ink-primary transition-colors duration-150 cursor-pointer whitespace-nowrap"
      >
        <span className="truncate">{selectedOption?.label}</span>
        <ChevronDown
          className={`h-4 w-4 text-ink-subtle shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          strokeWidth={1.75}
        />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-label={ariaLabel}
          className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} mt-1.5 min-w-full w-52 max-w-[calc(100vw-1.5rem)] max-h-[70dvh] overflow-y-auto z-40 rounded-lg bg-surface-glass backdrop-blur-md border border-line p-1 ${menuClassName}`}
        >
          {options.map((opt, idx) => {
            const active = opt.value === value;
            const prevGroup = idx > 0 ? options[idx - 1].group : undefined;
            const showGroupHeader = hasGroups && opt.group && opt.group !== prevGroup;

            return (
              <li key={opt.value} role="option" aria-selected={active}>
                {showGroupHeader && (
                  <div
                    className={`px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle select-none ${
                      idx === 0 ? 'pt-1.5' : 'mt-1.5 pt-2 border-t border-line-subtle'
                    }`}
                  >
                    {opt.group}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full px-2.5 py-2 rounded-md text-left text-xs flex items-center justify-between gap-2 transition-colors duration-150 cursor-pointer ${
                    active
                      ? 'bg-hover-strong text-ink-strong font-medium'
                      : 'text-ink-muted hover:bg-hover hover:text-ink-primary'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  <span className="inline-flex items-center gap-2 shrink-0">
                    {opt.meta && (
                      <span className="font-mono tabular-nums text-2xs text-ink-subtle">
                        {opt.meta}
                      </span>
                    )}
                    {active && <Check className="h-3.5 w-3.5 text-ink-strong" strokeWidth={1.75} />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
