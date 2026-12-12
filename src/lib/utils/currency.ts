import { BillingCycle } from '../types';
import { DEFAULT_OFFLINE_RATES, exchangeRateService } from '../services/exchangeRateService';

export const SUPPORTED_CURRENCIES = [
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
  { code: 'CAD', symbol: 'CA$', name: 'Canadian Dollar' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen' },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar' },
  { code: 'NZD', symbol: 'NZ$', name: 'New Zealand Dollar' },
  { code: 'BRL', symbol: 'R$', name: 'Brazilian Real' },
  { code: 'AED', symbol: 'AED', name: 'UAE Dirham' },
];

/**
 * Best guess at the user's own currency for brand new profiles.
 * Most Sweep users are in India, so INR for an Indian timezone or locale, USD otherwise.
 * Only meaningful in the browser; returns USD on the server.
 */
export function getDefaultCurrency(): string {
  if (typeof window === 'undefined') return 'USD';
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
    if (tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta' || langs.some((l) => /-IN$/i.test(l || ''))) {
      return 'INR';
    }
  } catch {
    // fall through
  }
  return 'USD';
}

/**
 * Format a number into clean, human currency display
 */
export function formatCurrency(
  amount: number,
  currency: string = 'USD',
  options: { showCents?: boolean; compact?: boolean } = {}
): string {
  const { showCents = true, compact = false } = options;
  const curr = (currency || 'USD').toUpperCase().trim();
  // Digit grouping is locale-specific (e.g. India groups as 1,23,456 not 123,456) - 'en-US'
  // alone renders every currency with Western thousands grouping, which is wrong for INR.
  const locale = curr === 'INR' ? 'en-IN' : 'en-US';

  // Special rounding for zero-decimal currencies like JPY / KRW
  const isZeroDecimal = ['JPY', 'KRW'].includes(curr);

  // Handle compact formatting for large numbers if needed
  if (compact && amount >= 1000) {
    try {
      return new Intl.NumberFormat(locale, {
        style: 'currency',
        currency: curr,
        notation: 'compact',
        maximumFractionDigits: 1,
      }).format(amount);
    } catch {
      return `${curr} ${amount >= 1000 ? `${(amount / 1000).toFixed(1)}k` : amount.toFixed(0)}`;
    }
  }

  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: curr,
      minimumFractionDigits: isZeroDecimal || !showCents ? 0 : amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: isZeroDecimal || !showCents ? 0 : 2,
    }).format(amount);
  } catch {
    return `${curr} ${amount.toFixed(isZeroDecimal ? 0 : 2)}`;
  }
}

/** Below this many whole units a total keeps its cents, so $1.50 and $1.60 stay different. */
const CENTS_BELOW = 100;

/**
 * A total or comparison in the display currency (Monthly equivalent, what is due, rankings).
 * One rule everywhere: cents below 100 units, whole units from 100 up, never decimals
 * for currencies without them (JPY, KRW). Round only here, never before.
 * A bill in its own currency uses formatCurrency instead, which keeps it exact.
 */
export function formatMoney(amount: number, currency: string = 'USD'): string {
  const curr = (currency || 'USD').toUpperCase().trim();
  const isZeroDecimal = ['JPY', 'KRW'].includes(curr);
  const showCents = !isZeroDecimal && Math.abs(amount) < CENTS_BELOW && Math.round(amount * 100) % 100 !== 0;
  const digits = showCents ? 2 : 0;
  const locale = curr === 'INR' ? 'en-IN' : 'en-US';
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: curr,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(amount);
  } catch {
    return `${curr} ${amount.toFixed(digits)}`;
  }
}

/**
 * Converts amount from one currency to another using the exchange rates table
 */
export function convertCurrency(
  amount: number,
  fromCurrency: string = 'USD',
  toCurrency: string = 'USD',
  rates: Record<string, number> = DEFAULT_OFFLINE_RATES
): number {
  return exchangeRateService.convert(amount, fromCurrency, toCurrency, rates);
}

/**
 * Format billing cycle label for concise UI display
 */
export function formatCycle(cycle: BillingCycle, customDays?: number): string {
  switch (cycle) {
    case 'monthly':
      return '/mo';
    case 'quarterly':
      return '/qtr';
    case 'yearly':
      return '/yr';
    case 'custom':
      return `/${customDays || 30}d`;
    default:
      return '';
  }
}

/**
 * Format billing cycle into full readable name
 */
export function formatCycleFull(cycle: BillingCycle, customDays?: number): string {
  switch (cycle) {
    case 'monthly':
      return 'Billed monthly';
    case 'quarterly':
      return 'Billed every 3 months';
    case 'yearly':
      return 'Billed annually';
    case 'custom':
      return `Billed every ${customDays || 30} days`;
    default:
      return 'Recurring';
  }
}
