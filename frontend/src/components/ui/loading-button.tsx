import * as React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface LoadingButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  /** Disables the button and shows a spinner while the request is in flight. */
  loading?: boolean;
}

/**
 * Drop-in `<button>` replacement that guards against double submits.
 * Keeps the caller's classes so existing visual styles are unchanged.
 */
export const LoadingButton = React.forwardRef<HTMLButtonElement, LoadingButtonProps>(
  ({ loading = false, disabled, children, className, ...props }, ref) => (
    <button
      ref={ref}
      disabled={disabled || loading}
      aria-busy={loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 disabled:cursor-not-allowed disabled:opacity-60',
        className
      )}
      {...props}
    >
      {loading && <Loader2 className="w-4 h-4 shrink-0 animate-spin" />}
      {children}
    </button>
  )
);
LoadingButton.displayName = 'LoadingButton';
