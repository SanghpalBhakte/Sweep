// Reminder preferences: what a person picked in Settings about being reminded.
// Pure, so Settings, the add forms and the bell all read them the same way.
import type { Profile, Subscription } from '@/lib/types';
import { DEFAULT_REMINDER_DAYS, type ReminderProfile } from './schedule';

/** The Reminder days a person can pick, furthest first. */
export const REMINDER_DAY_CHOICES = [7, 3, 1, 0] as const;

export interface ReminderPreferences {
  /** Off means no Reminders on any Channel, and an empty bell. */
  enabled: boolean;
  renewals: boolean;
  trials: boolean;
  /** Reminder days for new subscriptions, furthest first. */
  days: number[];
}

export function reminderPreferences(profile: ReminderProfile | null | undefined): ReminderPreferences {
  return {
    enabled: profile?.notifications_enabled !== false,
    renewals: profile?.notify_renewals !== false,
    trials: profile?.notify_trials !== false,
    days: reminderDaysFor(profile),
  };
}

/** The profile fields that hold these preferences, ready for updateProfile. */
export function preferencesToProfile(prefs: ReminderPreferences): Partial<Profile> {
  return {
    notifications_enabled: prefs.enabled,
    notify_renewals: prefs.renewals,
    notify_trials: prefs.trials,
    default_reminder_days: furthestFirst(prefs.days),
  };
}

/** The Reminder days a new subscription starts with: the person's own, or 3 and 1. */
export function reminderDaysFor(profile: Pick<ReminderProfile, 'default_reminder_days'> | null | undefined): number[] {
  const days = profile?.default_reminder_days;
  return days && days.length ? furthestFirst(days) : DEFAULT_REMINDER_DAYS;
}

/** Adds or removes a day. The last day can't be removed: with none, 3 and 1 would come back. */
export function toggleReminderDay(days: number[], day: number): number[] {
  if (!days.includes(day)) return furthestFirst([...days, day]);
  return days.length > 1 ? days.filter((d) => d !== day) : days;
}

export function reminderDayLabel(day: number): string {
  if (day === 0) return 'On renewal day';
  return day === 1 ? '1 day before' : `${day} days before`;
}

/** "7, 3 and 1 days before", "on renewal day only". */
export function describeReminderDays(days: number[]): string {
  const before = furthestFirst(days).filter((d) => d > 0);
  const onTheDay = days.includes(0);
  if (before.length === 0) return onTheDay ? 'on renewal day only' : 'never';
  const list = before.length === 1 ? String(before[0]) : `${before.slice(0, -1).join(', ')} and ${before.at(-1)}`;
  const unit = before.length === 1 && before[0] === 1 ? 'day' : 'days';
  return `${list} ${unit} before${onTheDay ? ', and on renewal day' : ''}`;
}

export function sameReminderDays(a: number[] | null | undefined, b: number[] | null | undefined): boolean {
  const x = new Set(a ?? []);
  const y = new Set(b ?? []);
  return x.size === y.size && [...x].every((d) => y.has(d));
}

/** Subscriptions that remind on days other than these, so Settings can offer to change them too. */
export function onOtherDays(subs: Subscription[], days: number[]): Subscription[] {
  return subs.filter(
    (s) => s.status !== 'archived' && s.status !== 'canceled' && !sameReminderDays(s.reminder_offsets, days)
  );
}

function furthestFirst(days: number[]): number[] {
  return [...new Set(days)].sort((a, b) => b - a);
}
