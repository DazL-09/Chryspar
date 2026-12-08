import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[#18181B] focus:ring-offset-2",
  {
    variants: {
      variant: {
        default: "border-transparent bg-[#18181B] text-white",
        secondary: "border-[#E5E7EB] bg-[#F4F4F5] text-[#18181B]",
        destructive: "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]",
        warning: "border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]",
        success: "border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]",
        outline: "border-[#E5E7EB] text-[#18181B] bg-white",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
