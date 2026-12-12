// What both Subscription store adapters do the same way.
import type { Subscription, SubscriptionFormData } from '@/lib/types';
import { mockSubscriptions } from '@/lib/mock/sampleData';
import { rollForwardRenewalDate } from '@/lib/utils/dates';

/**
 * A trial's next Charge is its Trial end. Renewal dates that already passed move to the next cycle, so totals, the
 * "this week" list and reminders keep working. The reminder cron saves the new
 * dates to the database; stores only fix them for display and the device copy.
 */
export function rollRenewalsForward(subs: Subscription[]): { subscriptions: Subscription[]; changed: boolean } {
  let changed = false;
  const subscriptions = subs.map((s) => {
    // A trial's first Charge is on its Trial end. Records saved before that rule could have
    // the two apart; show them together without counting it as a change to save.
    if (s.is_trial && s.trial_end_date && s.next_renewal_date !== s.trial_end_date) {
      return { ...s, next_renewal_date: s.trial_end_date };
    }
    if (s.status !== 'active' || s.is_trial || !s.next_renewal_date) return s;
    const next = rollForwardRenewalDate(s.next_renewal_date, s.billing_cycle, s.custom_interval_days);
    if (next === s.next_renewal_date) return s;
    changed = true;
    return { ...s, next_renewal_date: next };
  });
  return { subscriptions, changed };
}

export function soonestFirst(subs: Subscription[]): Subscription[] {
  return [...subs].sort(
    (a, b) => new Date(a.next_renewal_date).getTime() - new Date(b.next_renewal_date).getTime()
  );
}

export function newId(prefix: string): string {
  return typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${prefix}-${Date.now()}`;
}

export function categorySlug(name: string, slug?: string): string {
  return (
    slug?.trim().toLowerCase() ||
    name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
  );
}

/** The payment method types the database accepts. */
export function paymentMethodType(raw?: string | null): string {
  if (!raw) return 'credit_card';
  const t = raw.toLowerCase().trim();
  if (t === 'credit_card' || t === 'card') return 'credit_card';
  if (t === 'debit_card') return 'debit_card';
  if (t === 'bank_account' || t === 'bank') return 'bank_account';
  if (t === 'paypal') return 'paypal';
  if (t === 'apple_pay') return 'apple_pay';
  if (t === 'upi' || t === 'google_pay' || t === 'cash') return t;
  return 'other';
}

/** The first few sample subscriptions, as forms an account can save. */
export function starterForms(): SubscriptionFormData[] {
  return mockSubscriptions.slice(0, 4).map((sub) => ({
    name: sub.name,
    description: sub.description,
    amount: sub.amount,
    currency: sub.currency,
    billing_cycle: sub.billing_cycle,
    status: sub.status,
    category_id: sub.category_id,
    start_date: sub.start_date,
    next_renewal_date: sub.next_renewal_date,
    is_trial: sub.is_trial,
    trial_end_date: sub.trial_end_date,
    reminder_offsets: sub.reminder_offsets,
    value_rating: sub.value_rating,
    cancel_url: sub.cancel_url,
    notes: sub.notes,
  }));
}

/** Kept on the device whoever is signed in; Clear all data removes them too. */
export const DEVICE_KEYS = [
  'sift_statement_column_mappings_v1',
  'sift_onboarding_dismissed_v1',
  'sweep_onboarding_dismissed_v1',
];
