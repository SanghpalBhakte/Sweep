// What a subscription costs: per month, per charge, and the charges in a date
// range. Every money total in the app comes through here, so billing cycles,
// currency conversion and split subscriptions are handled in one place.
import { addDays, differenceInCalendarDays, format, isAfter, isBefore, parseISO, startOfDay } from 'date-fns';
import type { BillingCycle, SubscriptionShare } from '../types';
import { convertCurrency } from '../utils/currency';
import { addCycles } from '../utils/dates';
import { shareSummary } from '../utils/shares';

/** The fields cost needs. Plans, presets and import candidates can pass the same shape. */
export interface CostSub {
  amount: number;
  currency?: string | null;
  billing_cycle: BillingCycle;
  custom_interval_days?: number | null;
  next_renewal_date?: string | null;
  shares?: SubscriptionShare[] | null;
}

/**
 * How to show the money. Without a view, amounts stay in the subscription's own
 * currency at full price. With one, they are converted to view.currency, and a
 * split subscription counts only your part unless part is 'full'.
 */
export interface CostView {
  currency: string;
  rates: Record<string, number>;
  part?: 'yours' | 'full';
}

export interface Charge {
  date: string; // yyyy-MM-dd
  amount: number;
}

/** Average days in a month, for custom cycles like "every 28 days". */
const DAYS_PER_MONTH = 30.4375;

/** One charge: the price, or your part of it, in the view's currency. */
export function chargeAmount(sub: CostSub, view?: CostView): number {
  if (!(sub.amount > 0)) return 0;
  if (!view) return sub.amount;
  const split = view.part !== 'full' && sub.shares?.length;
  const own = split ? shareSummary({ ...sub, next_renewal_date: sub.next_renewal_date ?? '' }).yourPart : sub.amount;
  // No currency saved means it was entered in the currency the person shows money in
  return convertCurrency(own, sub.currency || view.currency, view.currency, view.rates);
}

/** What it costs per month, whatever the billing cycle. */
export function monthlyCost(sub: CostSub, view?: CostView): number {
  const charge = chargeAmount(sub, view);
  switch (sub.billing_cycle) {
    case 'quarterly':
      return charge / 3;
    case 'yearly':
      return charge / 12;
    case 'custom':
      return sub.custom_interval_days && sub.custom_interval_days > 0
        ? (charge / sub.custom_interval_days) * DAYS_PER_MONTH
        : charge;
    default:
      return charge;
  }
}

/**
 * Every charge from `from` to `to`, both days included, counted in whole cycles
 * from next_renewal_date. A weekly plan shows up every week, a yearly one once.
 */
export function chargesBetween(sub: CostSub, from: Date, to: Date, view?: CostView): Charge[] {
  if (!sub.next_renewal_date) return [];
  const first = parseISO(sub.next_renewal_date);
  if (Number.isNaN(first.getTime())) return [];
  const start = startOfDay(from);
  const end = startOfDay(to);
  const amount = chargeAmount(sub, view);

  const out: Charge[] = [];
  // Hard cap so bad data can never loop forever
  for (let k = 0; k < 2000; k++) {
    const date = addCycles(first, sub.billing_cycle, sub.custom_interval_days, k);
    if (isAfter(date, end)) break;
    if (isBefore(date, start)) continue;
    out.push({ date: format(date, 'yyyy-MM-dd'), amount });
  }
  return out;
}

/** Sum of monthlyCost over many subscriptions. */
export function totalMonthly(subs: CostSub[], view: CostView): number {
  return subs.reduce((sum, s) => sum + monthlyCost(s, view), 0);
}

export interface UpcomingCharge<S> extends Charge {
  subscription: S;
  /** Days from today: 0 is today. */
  days: number;
}

/** Every Charge from today through `days` days ahead, both included, soonest first. */
export function upcomingCharges<S extends CostSub>(
  subs: S[],
  days: number,
  view?: CostView,
  today: Date = new Date()
): UpcomingCharge<S>[] {
  const start = startOfDay(today);
  return subs
    .flatMap((subscription) =>
      chargesBetween(subscription, start, addDays(start, days), view).map((c) => ({
        ...c,
        subscription,
        days: differenceInCalendarDays(parseISO(c.date), start),
      }))
    )
    .sort((a, b) => a.days - b.days);
}
