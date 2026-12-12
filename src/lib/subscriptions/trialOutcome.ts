// Trial outcome: what happened when a Free trial reached its Trial end.
// Sweep never records one for the person; these are the changes their answer makes.
import type { Subscription, SubscriptionFormData } from '@/lib/types';
import { rollForwardRenewalDate, trialEndDate } from '@/lib/utils/dates';

export type TrialOutcome = 'kept' | 'cancelled';

export function trialOutcomeChanges(
  sub: Pick<Subscription, 'billing_cycle' | 'custom_interval_days' | 'next_renewal_date' | 'trial_end_date'>,
  outcome: TrialOutcome,
  today: Date = new Date()
): Partial<SubscriptionFormData> {
  if (outcome === 'cancelled') return { status: 'canceled' };
  // Kept: the first Charge was on the Trial end; it now renews every cycle from there
  return {
    is_trial: false,
    trial_end_date: null,
    next_renewal_date: rollForwardRenewalDate(trialEndDate(sub), sub.billing_cycle, sub.custom_interval_days, today),
  };
}
