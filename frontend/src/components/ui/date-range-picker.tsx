import * as React from 'react';
import { format } from 'date-fns';
import { id } from 'date-fns/locale';
import { Calendar as CalendarIcon, ChevronDown } from 'lucide-react';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';

export interface DateRange {
  from?: Date;
  to?: Date;
}

interface DateRangePickerProps {
  value: DateRange;
  onChange: (range: DateRange) => void;
  className?: string;
}

export const DateRangePicker: React.FC<DateRangePickerProps> = ({ value, onChange, className }) => {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const label = value.from
    ? `${format(value.from, 'dd MMM yyyy', { locale: id })}${
        value.to ? ` – ${format(value.to, 'dd MMM yyyy', { locale: id })}` : ' – …'
      }`
    : 'Rentang tanggal';

  return (
    <div className={cn('relative', className)} ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="inline-flex h-9 items-center gap-2 rounded-xl border border-[#E5E7EB] bg-white px-3 text-sm text-[#18181B] hover:bg-[#F9FAFB] focus:outline-none focus:ring-2 focus:ring-[#18181B]/20"
      >
        <CalendarIcon className="h-4 w-4 text-[#71717A]" />
        <span className={value.from ? 'tabular-nums' : 'text-[#71717A]'}>{label}</span>
        <ChevronDown
          className={cn('h-3.5 w-3.5 text-[#71717A] transition-transform', open && 'rotate-180')}
        />
      </button>

      {open && (
        <div className="absolute left-0 z-40 mt-2 max-w-[calc(100vw-2rem)] overflow-x-auto rounded-xl border border-[#E5E7EB] bg-white shadow-lg">
          <Calendar
            mode="range"
            selected={value.from ? { from: value.from, to: value.to } : undefined}
            onSelect={(range) => onChange(range ?? {})}
            numberOfMonths={1}
          />
          <div className="flex items-center justify-between border-t border-[#E5E7EB] px-3 py-2">
            <button
              type="button"
              onClick={() => {
                onChange({});
                setOpen(false);
              }}
              className="text-xs font-medium text-[#71717A] hover:text-[#18181B]"
            >
              Reset
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-xl bg-[#18181B] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#27272A]"
            >
              Terapkan
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
