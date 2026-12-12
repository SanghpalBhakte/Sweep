// Overview and Insights must show the same money for the same period.
// Fixed day and fixed rates, with the sample subscriptions (billed in INR, shown in USD).
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { calculateDashboardStats, calculateTopSubscriptions, calculateUpcoming30DayCharges } from './analytics';
import { formatMoney } from './currency';
import { monthlyCost, upcomingCharges, type CostView } from '../subscriptions/cost';
import type { Subscription } from '../types';

const rates = { USD: 1, INR: 92.84, JPY: 161.43 };
const usd: CostView = { currency: 'USD', rates };

const sub = (over: Partial<Subscription>): Subscription =>
  ({
    id: over.name,
    currency: 'INR',
    billing_cycle: 'monthly',
    status: 'active',
    value_rating: 'useful',
    ...over,
  }) as Subscription;

// 12 Dec 2026 at noon, local time
beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 12, 12));
});
afterAll(() => vi.useRealTimers());

const sample = () => [
  sub({ name: 'Spotify Premium', amount: 139, next_renewal_date: '2026-12-14' }),
  sub({ name: 'YouTube Premium (Trial)', amount: 149, next_renewal_date: '2026-12-17', is_trial: true }),
  sub({ name: 'Google One 100 GB', amount: 1300, billing_cycle: 'yearly', next_renewal_date: '2026-12-30' }),
];

describe('Overview and Insights agree', () => {
  it('ranks Spotify and YouTube apart, in order', () => {
    const top = calculateTopSubscriptions(sample(), 5, 'USD', rates);
    const shown = top.map((t) => `${t.subscription.name} ${formatMoney(t.convertedMonthlyAmount, 'USD')}`);
    expect(shown).toEqual([
      'YouTube Premium (Trial) $1.60',
      'Spotify Premium $1.50',
      'Google One 100 GB $1.17',
    ]);
  });

  it('shows the same seven-day subtotal from both calculations', () => {
    const overview = upcomingCharges(sample(), 7, usd).reduce((a, c) => a + c.amount, 0);
    const insights = calculateUpcoming30DayCharges(sample(), 7, 'USD', rates).reduce((a, c) => a + c.convertedAmount, 0);
    expect(formatMoney(overview, 'USD')).toBe('$3.10');
    expect(formatMoney(insights, 'USD')).toBe(formatMoney(overview, 'USD'));
  });

  it('keeps the monthly equivalent and the 30-day total apart for a yearly plan', () => {
    const stats = calculateDashboardStats(sample(), 'USD', rates);
    // A twelfth of the yearly plan goes into the monthly equivalent
    expect(stats.monthlyTotal).toBeCloseTo((139 + 149 + 1300 / 12) / 92.84, 10);
    expect(formatMoney(stats.monthlyTotal, 'USD')).toBe('$4.27');
    // The full yearly charge is due inside 30 days
    expect(formatMoney(stats.upcoming30DaysTotal, 'USD')).toBe('$17.10');
  });

  it('leaves a yearly renewal outside the window out of the 30-day total', () => {
    const later = [sub({ name: 'Yearly later', amount: 1300, billing_cycle: 'yearly', next_renewal_date: '2027-03-01' })];
    const stats = calculateDashboardStats(later, 'USD', rates);
    expect(stats.upcoming30DaysTotal).toBe(0);
    expect(stats.monthlyTotal).toBeCloseTo(monthlyCost(later[0], usd), 10);
  });

  it('shows yen without decimals', () => {
    const stats = calculateDashboardStats(sample(), 'JPY', rates);
    expect(formatMoney(stats.monthlyTotal, 'JPY')).toMatch(/^¥\d+$/);
  });
});
