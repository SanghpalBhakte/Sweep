import { describe, expect, it } from 'vitest';
import type { Subscription } from '@/lib/types';
import {
  describeReminderDays,
  onOtherDays,
  preferencesToProfile,
  reminderDayLabel,
  reminderDaysFor,
  reminderPreferences,
  toggleReminderDay,
} from './preferences';

const sub = (id: string, reminder_offsets: number[], status: Subscription['status'] = 'active') =>
  ({ id, reminder_offsets, status }) as Subscription;

describe('Reminder preferences', () => {
  it('reads a profile, with everything on and 3 and 1 days when nothing is saved', () => {
    expect(reminderPreferences(null)).toEqual({ enabled: true, renewals: true, trials: true, days: [3, 1] });
    expect(
      reminderPreferences({ notifications_enabled: false, notify_trials: false, default_reminder_days: [1, 7, 3] })
    ).toEqual({ enabled: false, renewals: true, trials: false, days: [7, 3, 1] });
  });

  it('writes back the same profile fields it reads', () => {
    const prefs = { enabled: true, renewals: false, trials: true, days: [1, 7] };
    expect(reminderPreferences(preferencesToProfile(prefs))).toEqual({ ...prefs, days: [7, 1] });
  });

  it('gives new subscriptions the Settings days, or 3 and 1 when there are none', () => {
    expect(reminderDaysFor({ default_reminder_days: [7, 3, 1] })).toEqual([7, 3, 1]);
    expect(reminderDaysFor({ default_reminder_days: [] })).toEqual([3, 1]);
    expect(reminderDaysFor(undefined)).toEqual([3, 1]);
  });

  it('adds and removes days, furthest first, but never the last one', () => {
    expect(toggleReminderDay([3, 1], 7)).toEqual([7, 3, 1]);
    expect(toggleReminderDay([7, 3, 1], 3)).toEqual([7, 1]);
    expect(toggleReminderDay([1], 1)).toEqual([1]);
  });

  it('describes days the way Settings and the add form show them', () => {
    expect(reminderDayLabel(0)).toBe('On renewal day');
    expect(reminderDayLabel(1)).toBe('1 day before');
    expect(describeReminderDays([1, 7, 3])).toBe('7, 3 and 1 days before');
    expect(describeReminderDays([1])).toBe('1 day before');
    expect(describeReminderDays([3, 0])).toBe('3 days before, and on renewal day');
    expect(describeReminderDays([0])).toBe('on renewal day only');
  });

  it('finds the subscriptions on other days, ignoring order and ones that no longer renew', () => {
    const subs = [
      sub('same', [1, 3, 7]),
      sub('fewer', [3, 1]),
      sub('paused', [3], 'paused'),
      sub('canceled', [3, 1], 'canceled'),
      sub('archived', [3, 1], 'archived'),
    ];
    expect(onOtherDays(subs, [7, 3, 1]).map((s) => s.id)).toEqual(['fewer', 'paused']);
  });
});
