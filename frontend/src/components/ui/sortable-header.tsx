import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { cn } from '@/lib/utils';

export type SortDirection = 'asc' | 'desc' | null;

interface SortableHeaderProps {
  label: string;
  direction: SortDirection;
  onClick: () => void;
  align?: 'left' | 'right' | 'center';
  className?: string;
}

export const SortableHeader: React.FC<SortableHeaderProps> = ({
  label,
  direction,
  onClick,
  align = 'left',
  className,
}) => {
  const Icon = direction === 'asc' ? ArrowUp : direction === 'desc' ? ArrowDown : ArrowUpDown;

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1 font-semibold uppercase tracking-wider hover:text-[#18181B] transition-colors select-none',
        align === 'right' && 'ml-auto justify-end',
        align === 'center' && 'mx-auto justify-center',
        direction ? 'text-[#18181B]' : 'text-inherit',
        className
      )}
    >
      <span>{label}</span>
      <Icon className={cn('w-3.5 h-3.5 flex-shrink-0', !direction && 'opacity-40')} />
    </button>
  );
};
