import React from 'react';
import { currencyExponent, formatMoneyInput, getActiveCurrencyCode, getCurrencySymbol } from '@/lib/utils';

interface MoneyInputProps {
  value: string;
  onChange: (formatted: string) => void;
  placeholder?: string;
  required?: boolean;
  className?: string;
  currencyCode?: string;
}

export const MoneyInput: React.FC<MoneyInputProps> = ({
  value,
  onChange,
  placeholder,
  required,
  className = 'py-2',
  currencyCode,
}) => {
  const code = currencyCode ?? getActiveCurrencyCode();
  return (
    <div className="relative mt-1">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm font-medium text-[#71717A]">
        {getCurrencySymbol(code)}
      </span>
      <input
        type="text"
        inputMode={currencyExponent(code) > 0 ? 'decimal' : 'numeric'}
        required={required}
        value={value}
        onChange={(e) => onChange(formatMoneyInput(e.target.value, code))}
        placeholder={placeholder}
        className={`block w-full pl-9 pr-3 text-sm text-[#18181B] border border-[#E5E7EB] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#18181B] tabular-nums ${className}`}
      />
    </div>
  );
};
