import { describe, expect, it } from 'vitest';
import { chargeAmount, chargesBetween, monthlyCost, totalMonthly, type CostSub, type CostView } from './cost';

const rates = { USD: 1, INR: 80 };
const inINR: CostView = { currency: 'INR', rates };

const sub = (over: Partial<CostSub> = {}): CostSub => ({
  amount: 1200,
  currency: 'INR',
  billing_cycle: 'monthly',
  custom_interval_days: null,
  next_renewal_date: '2026-01-10',
  shares: null,
  ...over,
});

describe('monthlyCost', () => {
  it.each([
    ['monthly', null, 1200],
    ['quarterly', null, 400],
    ['yearly', null, 100],
    ['custom', 28, (1200 / 28) * 30.4375],
    ['custom', null, 1200], // no day count saved: one charge a month
  ] as const)('%s every %s days costs %d a month', (cycle, days, expected) => {
    expect(monthlyCost(sub({ billing_cycle: cycle, custom_interval_days: days }))).toBeCloseTo(expected, 6);
  });

  it('converts to the display currency', () => {
    expect(monthlyCost(sub({ amount: 10, currency: 'USD' }), inINR)).toBe(800);
  });

  it('treats a missing currency as the display currency', () => {
    expect(monthlyCost(sub({ amount: 10, currency: null }), inINR)).toBe(10);
  });

  it('counts only your part of a split subscription, unless asked for the full price', () => {
    const split = sub({ amount: 649, shares: [{ name: 'Asha', amount: 200 }, { name: 'Ravi', amount: 200 }] });
    expect(monthlyCost(split, inINR)).toBe(249);
    expect(monthlyCost(split, { ...inINR, part: 'full' })).toBe(649);
    // Without a view: the subscription's own price
    expect(monthlyCost(split)).toBe(649);
  });

  it('is 0 for a free or broken amount', () => {
    expect(monthlyCost(sub({ amount: 0 }))).toBe(0);
    expect(monthlyCost(sub({ amount: Number.NaN }))).toBe(0);
  });
});

describe('chargeAmount', () => {
  it('is one charge, not per month', () => {
    expect(chargeAmount(sub({ billing_cycle: 'yearly', amount: 1499 }), inINR)).toBe(1499);
  });
});

describe('chargesBetween', () => {
  const from = new Date(2026, 0, 10);

  it('counts a weekly plan every week it repeats', () => {
    const weekly = sub({ billing_cycle: 'custom', custom_interval_days: 7, amount: 99 });
    expect(chargesBetween(weekly, from, new Date(2026, 0, 17), inINR)).toEqual([
      { date: '2026-01-10', amount: 99 },
      { date: '2026-01-17', amount: 99 },
    ]);
  });

  it('counts a yearly plan once', () => {
    const yearly = sub({ billing_cycle: 'yearly' });
    expect(chargesBetween(yearly, from, new Date(2026, 11, 31))).toHaveLength(1);
  });

  it('skips charges before the start and keeps month ends from drifting', () => {
    const endOfMonth = sub({ next_renewal_date: '2025-10-31' });
    expect(chargesBetween(endOfMonth, new Date(2026, 0, 1), new Date(2026, 2, 31)).map((c) => c.date)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
    ]);
  });

  it('gives nothing without a usable renewal date', () => {
    expect(chargesBetween(sub({ next_renewal_date: null }), from, new Date(2026, 1, 1))).toEqual([]);
    expect(chargesBetween(sub({ next_renewal_date: 'soon' }), from, new Date(2026, 1, 1))).toEqual([]);
  });

  it('uses your part for each charge', () => {
    const split = sub({ amount: 600, shares: [{ name: 'Asha', amount: 300 }] });
    expect(chargesBetween(split, from, from, inINR)).toEqual([{ date: '2026-01-10', amount: 300 }]);
  });
});

describe('totalMonthly', () => {
  it('adds up mixed cycles and currencies in the display currency', () => {
    const subs = [sub(), sub({ billing_cycle: 'yearly', amount: 12, currency: 'USD' })];
    expect(totalMonthly(subs, inINR)).toBe(1200 + 80);
  });
});
