import * as React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { DayPicker } from 'react-day-picker';
import { cn } from '@/lib/utils';
import { buttonVariants } from '@/components/ui/button';

export type CalendarProps = React.ComponentProps<typeof DayPicker>;

function Calendar({ className, classNames, showOutsideDays = true, ...props }: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn('p-3', className)}
      classNames={{
        months: 'flex flex-col sm:flex-row gap-4',
        month: 'flex flex-col gap-4',
        month_caption: 'flex justify-center pt-1 relative items-center w-full',
        caption_label: 'text-sm font-medium text-[#18181B]',
        nav: 'flex items-center justify-between absolute inset-x-1 top-1',
        button_previous: cn(
          buttonVariants({ variant: 'outline' }),
          'h-7 w-7 bg-transparent p-0 opacity-60 hover:opacity-100'
        ),
        button_next: cn(
          buttonVariants({ variant: 'outline' }),
          'h-7 w-7 bg-transparent p-0 opacity-60 hover:opacity-100'
        ),
        month_grid: 'w-full border-collapse',
        weekdays: 'flex',
        weekday: 'text-[#71717A] rounded-md w-9 font-normal text-[0.8rem]',
        week: 'flex w-full mt-2',
        day: 'h-9 w-9 text-center text-sm p-0 relative focus-within:relative focus-within:z-20',
        day_button: cn(
          buttonVariants({ variant: 'ghost' }),
          'h-9 w-9 p-0 font-normal rounded-xl aria-selected:opacity-100'
        ),
        selected:
          '[&>button]:bg-[#18181B] [&>button]:text-white [&>button]:font-semibold [&>button]:hover:bg-[#18181B] [&>button]:hover:text-white',
        range_start:
          'bg-[#DCFCE7] rounded-l-xl [&>button]:bg-[#18181B] [&>button]:text-white [&>button]:font-semibold [&>button]:hover:bg-[#18181B]',
        range_end:
          'bg-[#DCFCE7] rounded-r-xl [&>button]:bg-[#18181B] [&>button]:text-white [&>button]:font-semibold [&>button]:hover:bg-[#18181B]',
        range_middle:
          'bg-[#DCFCE7] rounded-none [&>button]:bg-transparent [&>button]:text-[#15803D] [&>button]:font-medium [&>button]:hover:bg-[#BBF7D0]',
        today: '[&>button]:border [&>button]:border-[#18181B]/40 [&>button]:font-semibold',
        outside: 'text-[#71717A] opacity-50',
        disabled: 'text-[#71717A] opacity-50',
        hidden: 'invisible',
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation, className: iconClassName, ...iconProps }) =>
          orientation === 'left' ? (
            <ChevronLeft className={cn('h-4 w-4', iconClassName)} {...iconProps} />
          ) : (
            <ChevronRight className={cn('h-4 w-4', iconClassName)} {...iconProps} />
          ),
      }}
      {...props}
    />
  );
}
Calendar.displayName = 'Calendar';

export { Calendar };
