export const DEFAULT_CURRENCY_CODE = 'IDR';

export const SUPPORTED_CURRENCIES: Record<string, { exponent: number; locale: string }> = {
  IDR: { exponent: 0, locale: 'id-ID' },
  USD: { exponent: 2, locale: 'en-US' },
  MYR: { exponent: 2, locale: 'ms-MY' },
  SGD: { exponent: 2, locale: 'en-SG' },
  EUR: { exponent: 2, locale: 'en-IE' },
  JPY: { exponent: 0, locale: 'ja-JP' },
};

export function normalizeCurrencyCode(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const code = input.trim().toUpperCase();
  return Object.prototype.hasOwnProperty.call(SUPPORTED_CURRENCIES, code) ? code : null;
}

export function currencyExponent(code: string): number {
  return SUPPORTED_CURRENCIES[code]?.exponent ?? SUPPORTED_CURRENCIES[DEFAULT_CURRENCY_CODE].exponent;
}

export function parseCurrencyCodeInput(body: any): { currencyCode?: string; error?: string } {
  const raw = body?.currency_code;
  if (raw === undefined || raw === null || raw === '') {
    return {};
  }
  const code = normalizeCurrencyCode(raw);
  if (!code) {
    return { error: 'currency_code tidak didukung' };
  }
  return { currencyCode: code };
}
