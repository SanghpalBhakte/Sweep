import {
  addDays,
  addMonths,
  differenceInDays,
  format,
  isAfter,
  isBefore,
  isToday,
  isTomorrow,
  parseISO,
  startOfDay,
} from 'date-fns';

/**
 * Format date nicely, e.g. "Oct 14, 2026" or "Tomorrow"
 */
export function formatDate(dateInput: string | Date): string {
  const date = typeof dateInput === 'string' ? parseISO(dateInput) : dateInput;
  return format(date, 'MMM d, yyyy');
}

/**
 * Format short date, e.g. "Oct 14"
 */
export function formatShortDate(dateInput: string | Date): string {
  const date = typeof dateInput === 'string' ? parseISO(dateInput) : dateInput;
  return format(date, 'MMM d');
}

/**
 * Calculate days remaining until a target date from today
 */
export function getDaysUntil(dateInput: string | Date): number {
  const targetDate = startOfDay(
    typeof dateInput === 'string' ? parseISO(dateInput) : dateInput
  );
  const today = startOfDay(new Date());
  return differenceInDays(targetDate, today);
}

/**
 * When a trial ends: its own end date, or the first charge when none was saved.
 * Overview, the Review trial row and the calendar file all use this, so they agree.
 */
export function trialEndDate(sub: { trial_end_date?: string | null; next_renewal_date: string }): string {
  return sub.trial_end_date || sub.next_renewal_date;
}

/**
 * An active Free trial past its Trial end, with no Trial outcome recorded yet.
 * It is "ended, kept or cancelled?", never overdue.
 */
export function trialEnded(
  sub: { status: string; is_trial?: boolean | null; trial_end_date?: string | null; next_renewal_date: string },
  today: Date = new Date()
): boolean {
  if (sub.status !== 'active' || !sub.is_trial) return false;
  return differenceInDays(startOfDay(parseISO(trialEndDate(sub))), startOfDay(today)) < 0;
}

/**
 * Return friendly relative label for upcoming renewals / trials
 */
export function getCountdownBadge(dateInput: string | Date): {
  label: string;
  urgent: boolean;
  warning: boolean;
  days: number;
} {
  const date = typeof dateInput === 'string' ? parseISO(dateInput) : dateInput;
  const days = getDaysUntil(date);

  if (isToday(date) || days === 0) {
    return { label: 'Today', urgent: true, warning: false, days: 0 };
  }
  if (isTomorrow(date) || days === 1) {
    return { label: 'Tomorrow', urgent: true, warning: false, days: 1 };
  }
  if (days < 0) {
    return { label: `${Math.abs(days)}d overdue`, urgent: true, warning: false, days };
  }
  if (days <= 3) {
    return { label: `In ${days} days`, urgent: false, warning: true, days };
  }
  if (days <= 7) {
    return { label: `In ${days} days`, urgent: false, warning: false, days };
  }
  return { label: formatShortDate(date), urgent: false, warning: false, days };
}

/**
 * Checks if a renewal is occurring within specified days (default 7 days)
 */
export function isUpcomingSoon(dateInput: string | Date, withinDays: number = 7): boolean {
  const days = getDaysUntil(dateInput);
  return days >= 0 && days <= withinDays;
}


/**
 * If a renewal date is already in the past, move it forward by whole billing
 * cycles until it is today or later. Steps are counted from the original date so
 * month ends do not drift (Jan 31 -> Feb 28 -> Mar 31, not Mar 28).
 * Returns the same string when nothing needs to change.
 */
export function rollForwardRenewalDate(
  dateStr: string,
  cycle: 'monthly' | 'quarterly' | 'yearly' | 'custom',
  customDays?: number | null,
  today: Date = new Date()
): string {
  if (!dateStr) return dateStr;
  const original = startOfDay(parseISO(dateStr));
  const base = startOfDay(today);
  if (Number.isNaN(original.getTime()) || !isBefore(original, base)) return dateStr;

  const stepFor = (k: number): Date => addCycles(original, cycle, customDays, k);

  let k = 1;
  let next = stepFor(k);
  // Hard cap so bad data can never loop forever (100 years of monthly cycles).
  while (isBefore(next, base) && k < 1200) {
    k += 1;
    next = stepFor(k);
  }
  return format(next, 'yyyy-MM-dd');
}

/**
 * The date k billing cycles after start. Always counted from start, so month ends
 * do not drift (Jan 31 + 2 months is Mar 31, not Mar 28). A custom cycle without
 * a day count is treated as 30 days.
 */
export function addCycles(
  start: Date,
  cycle: 'monthly' | 'quarterly' | 'yearly' | 'custom',
  customDays: number | null | undefined,
  k: number
): Date {
  if (cycle === 'custom') return addDays(start, k * Math.max(1, customDays || 30));
  const months = cycle === 'yearly' ? 12 : cycle === 'quarterly' ? 3 : 1;
  return addMonths(start, k * months);
}
