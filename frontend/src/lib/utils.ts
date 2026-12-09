import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { format } from "date-fns";
import type { DateRange } from "@/components/ui/date-range-picker";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatRupiah(val: number | null | undefined): string {
  if (val === null || val === undefined) return '-';
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(val);
}

export function toDateRange(from?: string | null, to?: string | null): DateRange {
  return {
    from: from ? new Date(`${from}T00:00:00`) : undefined,
    to: to ? new Date(`${to}T00:00:00`) : undefined,
  };
}

export function fromDateRange(range: DateRange): { from: string | null; to: string | null } {
  return {
    from: range.from ? format(range.from, 'yyyy-MM-dd') : null,
    to: range.to ? format(range.to, 'yyyy-MM-dd') : null,
  };
}

export function toIsoStart(date: string): string {
  return `${date}T00:00:00Z`;
}

export function toIsoEnd(date: string): string {
  return `${date}T23:59:59Z`;
}
