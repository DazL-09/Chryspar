import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { format } from "date-fns";
import type { DateRange } from "@/components/ui/date-range-picker";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const DEFAULT_CURRENCY_CODE = 'IDR';

export const SUPPORTED_CURRENCIES: Record<string, { exponent: number; locale: string; label: string }> = {
  IDR: { exponent: 0, locale: 'id-ID', label: 'Rupiah (IDR)' },
  USD: { exponent: 2, locale: 'en-US', label: 'US Dollar (USD)' },
  MYR: { exponent: 2, locale: 'ms-MY', label: 'Ringgit Malaysia (MYR)' },
  SGD: { exponent: 2, locale: 'en-SG', label: 'Singapore Dollar (SGD)' },
  EUR: { exponent: 2, locale: 'en-IE', label: 'Euro (EUR)' },
  JPY: { exponent: 0, locale: 'ja-JP', label: 'Yen (JPY)' },
};

let activeCurrencyCode = DEFAULT_CURRENCY_CODE;

export function normalizeCurrencyCode(code: string | null | undefined): string | null {
  if (!code) return null;
  const normalized = code.trim().toUpperCase();
  return Object.prototype.hasOwnProperty.call(SUPPORTED_CURRENCIES, normalized) ? normalized : null;
}

export function setActiveCurrencyCode(code: string | null | undefined): void {
  activeCurrencyCode = normalizeCurrencyCode(code) ?? DEFAULT_CURRENCY_CODE;
}

export function getActiveCurrencyCode(): string {
  return activeCurrencyCode;
}

export function currencyExponent(code?: string | null): number {
  const resolved = normalizeCurrencyCode(code) ?? activeCurrencyCode;
  return SUPPORTED_CURRENCIES[resolved].exponent;
}

export function getCurrencySymbol(code?: string | null): string {
  const resolved = normalizeCurrencyCode(code) ?? activeCurrencyCode;
  const locale = SUPPORTED_CURRENCIES[resolved].locale;
  const parts = new Intl.NumberFormat(locale, { style: 'currency', currency: resolved }).formatToParts(1);
  return parts.find((p) => p.type === 'currency')?.value ?? resolved;
}

export function formatMoney(val: number | null | undefined, currencyCode?: string | null): string {
  if (val === null || val === undefined) return '-';
  const resolved = normalizeCurrencyCode(currencyCode) ?? activeCurrencyCode;
  const { locale, exponent } = SUPPORTED_CURRENCIES[resolved];
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: resolved,
    minimumFractionDigits: exponent,
    maximumFractionDigits: exponent,
  }).format(val / 10 ** exponent);
}

export function formatRupiah(val: number | null | undefined): string {
  return formatMoney(val);
}

export function formatMoneyInput(val: string | number | null | undefined, currencyCode?: string | null): string {
  if (val === null || val === undefined || val === '') return '';
  const resolved = normalizeCurrencyCode(currencyCode) ?? activeCurrencyCode;
  const { locale, exponent } = SUPPORTED_CURRENCIES[resolved];
  if (typeof val === 'string') {
    const raw = val.trim();
    if (!raw) return '';
    const decimalSep =
      new Intl.NumberFormat(locale).formatToParts(1.5).find((p) => p.type === 'decimal')?.value ?? '.';
    const sepIndex = raw.indexOf(decimalSep);
    const intDigits = (sepIndex >= 0 ? raw.slice(0, sepIndex) : raw).replace(/\D/g, '');
    const groupedInt = intDigits
      ? new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Number(intDigits))
      : '';
    if (exponent === 0 || sepIndex < 0) return groupedInt;
    const fracDigits = raw.slice(sepIndex + decimalSep.length).replace(/\D/g, '').slice(0, exponent);
    return groupedInt + decimalSep + fracDigits;
  }
  if (!Number.isFinite(val)) return '';
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: exponent,
    maximumFractionDigits: exponent,
  }).format(val / 10 ** exponent);
}

export function formatRupiahInput(val: string | number | null | undefined): string {
  return formatMoneyInput(val);
}

export function parseMoneyInput(val: string, currencyCode?: string | null): number {
  const resolved = normalizeCurrencyCode(currencyCode) ?? activeCurrencyCode;
  const { locale, exponent } = SUPPORTED_CURRENCIES[resolved];
  const parts = new Intl.NumberFormat(locale).formatToParts(1234567.5);
  const groupSep = parts.find((p) => p.type === 'group')?.value ?? ',';
  const decimalSep = parts.find((p) => p.type === 'decimal')?.value ?? '.';
  const cleaned = String(val)
    .split(groupSep)
    .join('')
    .replace(/[^\d.,]/g, '')
    .replace(decimalSep === '.' ? ',' : '.', '');
  if (!cleaned || cleaned === '.') return 0;
  const major = parseFloat(cleaned.replace(',', '.'));
  if (!Number.isFinite(major)) return 0;
  return Math.round(major * 10 ** exponent);
}

export function parseRupiahInput(val: string): number {
  return parseMoneyInput(val);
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
  return `${date}T00:00:00+07:00`;
}

export function toIsoEnd(date: string): string {
  return `${date}T23:59:59+07:00`;
}
