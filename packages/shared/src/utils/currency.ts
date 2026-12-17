import { DEFAULT_CURRENCY, DEFAULT_LOCALE } from '../constants.js';

/**
 * Formats an amount held in minor units (cents) as a currency string.
 * Money is stored as integers to avoid floating-point rounding errors.
 *
 * @example formatPrice(129900) // "$1,299.00"
 */
export function formatPrice(
  amountInMinorUnits: number,
  currency: string = DEFAULT_CURRENCY,
  locale: string = DEFAULT_LOCALE,
): string {
  const { maximumFractionDigits = 2 } = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
  }).resolvedOptions();

  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(
    amountInMinorUnits / 10 ** maximumFractionDigits,
  );
}
