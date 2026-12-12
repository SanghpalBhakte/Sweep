import { describe, expect, it } from 'vitest';
import { trialOutcomeChanges } from './trialOutcome';

const today = new Date(2026, 11, 12);
const trial = { billing_cycle: 'monthly' as const, custom_interval_days: undefined, trial_end_date: '2026-12-05', next_renewal_date: '2026-12-05' };

describe('trialOutcomeChanges', () => {
  it('Kept: no longer a trial, renewing every cycle from its Trial end', () => {
    expect(trialOutcomeChanges(trial, 'kept', today)).toEqual({
      is_trial: false,
      trial_end_date: null,
      next_renewal_date: '2027-01-05',
    });
  });

  it('Kept with no end date: the first charge was the Trial end', () => {
    expect(trialOutcomeChanges({ ...trial, trial_end_date: null, next_renewal_date: '2026-11-20' }, 'kept', today).next_renewal_date).toBe(
      '2026-12-20'
    );
  });

  it('Cancelled: only the Status changes, so the Rating and history stay', () => {
    expect(trialOutcomeChanges(trial, 'cancelled', today)).toEqual({ status: 'canceled' });
  });
});
