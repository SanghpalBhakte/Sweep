import { describe, expect, it } from 'vitest';
import { buildSubscriptionIcs, calendarEvent } from './calendar';

const base = {
  id: 'abc',
  name: 'Netflix',
  amount: 499,
  currency: 'INR',
  billing_cycle: 'monthly' as const,
  custom_interval_days: undefined,
  next_renewal_date: '2099-03-05',
  is_trial: false,
  trial_end_date: undefined,
  cancel_url: 'https://www.netflix.com/cancelplan',
};

describe('buildSubscriptionIcs', () => {
  it('makes a repeating all-day event with an alarm the day before', () => {
    const ics = buildSubscriptionIcs(base, new Date('2026-10-24T10:00:00Z'));
    expect(ics).toContain('DTSTART;VALUE=DATE:20990305');
    expect(ics).toContain('DTEND;VALUE=DATE:20990306');
    expect(ics).toContain('RRULE:FREQ=MONTHLY');
    expect(ics).toContain('TRIGGER:-PT15H');
    expect(ics).toContain('DTSTAMP:20261024T100000Z');
    expect(ics.split('\r\n').every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });

  it('puts a trial end on its own date, once', () => {
    const trial = { ...base, is_trial: true, trial_end_date: '2099-01-10', billing_cycle: 'quarterly' as const };
    const ics = buildSubscriptionIcs(trial);
    expect(ics).toContain('DTSTART;VALUE=DATE:20990110');
    expect(ics).toContain('SUMMARY:Netflix free trial ends (then ₹499)');
    // "Free trial ends" every quarter would be wrong: it ends once
    expect(ics).not.toContain('RRULE');
    expect(calendarEvent(trial)).toEqual({ title: 'Netflix free trial ends (then ₹499)', date: '2099-01-10', repeats: false });
  });

  it('repeats a yearly renewal every year on the renewal date', () => {
    const ics = buildSubscriptionIcs({ ...base, billing_cycle: 'yearly', amount: 1300 });
    expect(ics).toContain('SUMMARY:Netflix renews (₹1\\,300)');
    expect(ics).toContain('DTSTART;VALUE=DATE:20990305');
    expect(ics).toContain('RRULE:FREQ=YEARLY');
  });

  it('repeats custom cycles every n days', () => {
    const ics = buildSubscriptionIcs({ ...base, billing_cycle: 'custom', custom_interval_days: 28 });
    expect(ics).toContain('RRULE:FREQ=DAILY;INTERVAL=28');
  });
});
