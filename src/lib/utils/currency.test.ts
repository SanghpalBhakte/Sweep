import { describe, expect, it } from 'vitest';
import { formatCurrency, formatMoney } from './currency';

describe('formatMoney: one rule for totals and comparisons', () => {
  it('keeps cents on small amounts, so close costs stay different', () => {
    expect(formatMoney(139 / 92.84, 'USD')).toBe('$1.50');
    expect(formatMoney(149 / 92.84, 'USD')).toBe('$1.60');
    expect(formatMoney(3.1, 'USD')).toBe('$3.10');
  });

  it('drops .00 on whole small amounts', () => {
    expect(formatMoney(4, 'USD')).toBe('$4');
    expect(formatMoney(0, 'USD')).toBe('$0');
  });

  it('shows whole units from 100 up', () => {
    expect(formatMoney(99.99, 'USD')).toBe('$99.99');
    expect(formatMoney(100.4, 'USD')).toBe('$100');
    expect(formatMoney(1588.6, 'INR')).toBe('₹1,589');
    expect(formatMoney(123456, 'INR')).toBe('₹1,23,456');
  });

  it('never shows decimals for currencies without them', () => {
    expect(formatMoney(242.3, 'JPY')).toBe('¥242');
    expect(formatMoney(1.6, 'JPY')).toBe('¥2');
  });

  it('rounds the same value the same way wherever it is shown', () => {
    const week = 139 / 92.84 + 149 / 92.84;
    expect(formatMoney(week, 'USD')).toBe('$3.10');
  });

  it('leaves exact bill amounts to formatCurrency', () => {
    expect(formatCurrency(1300, 'INR')).toBe('₹1,300');
    expect(formatCurrency(9.99, 'USD')).toBe('$9.99');
  });
});
