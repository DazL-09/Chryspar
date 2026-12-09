import React from 'react';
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
      <span className="inline-flex flex-col items-center gap-[2px] flex-shrink-0" aria-hidden="true">
        <svg
          viewBox="0 0 10 6"
          className={cn(
            'w-2.5 h-1.5 transition-colors',
            direction === 'asc' ? 'text-[#18181B]' : 'text-[#A1A1AA]/60'
          )}
          fill="currentColor"
        >
          <path d="M5 0L10 6H0L5 0Z" />
        </svg>
        <svg
          viewBox="0 0 10 6"
          className={cn(
            'w-2.5 h-1.5 transition-colors',
            direction === 'desc' ? 'text-[#18181B]' : 'text-[#A1A1AA]/60'
          )}
          fill="currentColor"
        >
          <path d="M5 6L0 0H10L5 6Z" />
        </svg>
      </span>
    </button>
  );
};
