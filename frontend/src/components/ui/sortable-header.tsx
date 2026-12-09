import React from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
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
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider hover:text-[#18181B] transition-colors select-none',
        align === 'right' && 'ml-auto justify-end',
        align === 'center' && 'mx-auto justify-center',
        direction ? 'text-[#18181B]' : 'text-inherit',
        className
      )}
    >
      <span>{label}</span>
      <span className="inline-flex flex-col -space-y-1.5 flex-shrink-0" aria-hidden="true">
        <ChevronUp
          className={cn(
            'w-3 h-3 transition-colors',
            direction === 'asc' ? 'text-[#18181B] stroke-[2.75]' : 'text-[#A1A1AA]/60'
          )}
        />
        <ChevronDown
          className={cn(
            'w-3 h-3 transition-colors',
            direction === 'desc' ? 'text-[#18181B] stroke-[2.75]' : 'text-[#A1A1AA]/60'
          )}
        />
      </span>
    </button>
  );
};
