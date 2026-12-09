import React from 'react';
import { formatRupiahInput } from '@/lib/utils';

interface RupiahInputProps {
  value: string;
  onChange: (formatted: string) => void;
  placeholder?: string;
  required?: boolean;
  className?: string;
}

export const RupiahInput: React.FC<RupiahInputProps> = ({
  value,
  onChange,
  placeholder,
  required,
  className = 'py-2',
}) => (
  <div className="relative mt-1">
    <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-medium text-[#71717A]">
      Rp
    </span>
    <input
      type="text"
      inputMode="numeric"
      required={required}
      value={value}
      onChange={(e) => onChange(formatRupiahInput(e.target.value))}
      placeholder={placeholder}
      className={`block w-full pl-9 pr-3 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums ${className}`}
    />
  </div>
);
