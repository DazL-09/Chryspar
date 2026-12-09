import * as React from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Styled native select that matches the shadcn control language used on the
 * filter bars. Keeps native keyboard/mobile behaviour and avoids an extra
 * Radix dependency.
 */
export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <div className="relative">
      <select
        ref={ref}
        className={cn(
          'h-9 w-full appearance-none rounded-xl border border-[#E5E7EB] bg-white pl-3 pr-8 text-sm text-[#18181B] focus:outline-none focus:ring-2 focus:ring-[#18181B]/20 disabled:cursor-not-allowed disabled:opacity-50',
          className
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717A]" />
    </div>
  )
);
Select.displayName = 'Select';
