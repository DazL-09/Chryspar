import * as React from "react";
import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-md bg-[#F4F4F5] chryspar-shimmer", className)} {...props} />;
}

export { Skeleton };
