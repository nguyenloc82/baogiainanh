import { parseClampedNumber } from '../../core/imageUtils';

interface NumberFieldProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  fallback?: number;
  round?: boolean;
  onChangeValue: (next: number) => void;
  labelClassName?: string;
  inputClassName?: string;
  className?: string;
}

/**
 * Ô nhập số có giới hạn `min..max` tự động clamp an toàn.
 */
export function NumberField({
  label,
  value,
  min,
  max,
  step = 1,
  fallback = min,
  round = false,
  onChangeValue,
  labelClassName = 'text-[10px] text-slate-500',
  inputClassName = 'mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-900 focus:border-slate-500 focus:outline-none',
  className = 'block',
}: NumberFieldProps) {
  return (
    <label className={className}>
      <span className={labelClassName}>{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => {
          const parsed = parseClampedNumber(e.target.value, min, max, fallback);
          onChangeValue(round ? Math.round(parsed) : parsed);
        }}
        className={inputClassName}
      />
    </label>
  );
}
