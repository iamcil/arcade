import { useEffect, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { BoardConfig } from '../../types/game';
import { AlertBanner } from '../ui/AlertBanner';
import { Button } from '../ui/Button';
import { IconButton } from '../ui/IconButton';
import { Modal } from '../ui/Modal';

interface CustomBoardModalProps {
  open: boolean;
  initialConfig: BoardConfig;
  onClose: () => void;
  onApply: (config: BoardConfig) => void;
}

interface NumberStepperProps {
  id: string;
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (next: number) => void;
}

function NumberStepper({
  id,
  label,
  value,
  min,
  max,
  onChange,
}: NumberStepperProps) {
  const clamp = (n: number) => Math.max(min, Math.min(max, n));

  return (
    <div>
      <label
        htmlFor={id}
        className="block text-xs font-medium text-ink-muted mb-1.5"
      >
        {label}
      </label>
      <div className="h-9 flex items-center rounded-lg bg-subtle border border-line focus-within:border-line-focus overflow-hidden">
        <IconButton
          variant="ghost"
          size="sm"
          label={`Decrease ${label}`}
          disabled={value <= min}
          onClick={() => onChange(clamp(value - 1))}
          className="h-full w-8 rounded-none border-r border-line-subtle"
        >
          <Minus className="h-3.5 w-3.5" strokeWidth={1.75} />
        </IconButton>

        <input
          id={id}
          type="number"
          min={min}
          max={max}
          value={value}
          onChange={(e) => {
            const parsed = Number.parseInt(e.target.value, 10);
            onChange(Number.isNaN(parsed) ? min : parsed);
          }}
          className="w-full h-full bg-transparent text-center font-mono tabular-nums text-sm text-ink-primary focus:outline-none"
        />

        <IconButton
          variant="ghost"
          size="sm"
          label={`Increase ${label}`}
          disabled={value >= max}
          onClick={() => onChange(clamp(value + 1))}
          className="h-full w-8 rounded-none border-l border-line-subtle"
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
        </IconButton>
      </div>
    </div>
  );
}

export function CustomBoardModal({
  open,
  initialConfig,
  onClose,
  onApply,
}: CustomBoardModalProps) {
  const [rows, setRows] = useState(initialConfig.rows);
  const [cols, setCols] = useState(initialConfig.cols);
  const [mines, setMines] = useState(initialConfig.mines);

  useEffect(() => {
    if (open) {
      setRows(initialConfig.rows);
      setCols(initialConfig.cols);
      setMines(initialConfig.mines);
    }
  }, [open, initialConfig]);

  const maxMines = Math.max(1, rows * cols - 9);
  const validRows = rows >= 6 && rows <= 24;
  const validCols = cols >= 6 && cols <= 36;
  const validMines = mines >= 1 && mines <= maxMines;
  const isValid = validRows && validCols && validMines;
  const density = rows > 0 && cols > 0 ? ((mines / (rows * cols)) * 100).toFixed(1) : '0.0';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid) return;
    onApply({
      id: 'custom',
      label: 'Custom',
      rows,
      cols,
      mines,
    });
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Custom Board"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit} disabled={!isValid}>
            Apply
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="grid grid-cols-3 gap-3">
          <NumberStepper
            id="custom-rows"
            label="Rows"
            value={rows}
            min={6}
            max={24}
            onChange={(val) => {
              setRows(val);
              const nextMax = Math.max(1, val * cols - 9);
              if (mines > nextMax) setMines(nextMax);
            }}
          />

          <NumberStepper
            id="custom-cols"
            label="Cols"
            value={cols}
            min={6}
            max={36}
            onChange={(val) => {
              setCols(val);
              const nextMax = Math.max(1, rows * val - 9);
              if (mines > nextMax) setMines(nextMax);
            }}
          />

          <NumberStepper
            id="custom-mines"
            label="Mines"
            value={mines}
            min={1}
            max={maxMines}
            onChange={setMines}
          />
        </div>

        <div className="pt-4 border-t border-line-subtle flex items-center justify-between text-xs text-ink-subtle font-mono tabular-nums">
          <span>
            {rows} × {cols}
          </span>
          <span>
            {rows * cols} cells · {density}%
          </span>
        </div>

        {!isValid && (
          <AlertBanner mode="danger">
            Rows 6–24, columns 6–36, mines 1–{maxMines}.
          </AlertBanner>
        )}
      </form>
    </Modal>
  );
}
