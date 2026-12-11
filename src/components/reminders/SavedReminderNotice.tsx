'use client';

import Link from 'next/link';
import { format, parseISO } from 'date-fns';
import { BellOff, BellRing, CalendarPlus, CheckCircle2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import type { Subscription } from '@/lib/types';
import { calendarEvent, downloadSubscriptionIcs } from '@/lib/utils/calendar';
import { DEFAULT_REMINDER_DAYS } from '@/lib/reminders/schedule';
import { useReminderStatus } from './useReminderStatus';
import { cn } from '@/lib/utils/cn';

/**
 * Right after a subscription is saved: whether Sweep will remind about it, and the
 * calendar file as the way to be reminded without an account.
 */
export function SavedReminderNotice({
  subscription,
  message,
  className,
}: {
  subscription: Subscription;
  /** The first line, e.g. Saved "Netflix". */
  message?: string;
  className?: string;
}) {
  const { user } = useAuth();
  const isTrial = Boolean(subscription.is_trial && subscription.trial_end_date);
  const status = useReminderStatus(
    isTrial ? 'trial' : 'renewal',
    subscription.reminder_offsets?.length ? subscription.reminder_offsets : DEFAULT_REMINDER_DAYS
  );
  const event = calendarEvent(subscription);
  const scheduled = status.state === 'scheduled';

  return (
    <div
      role="status"
      className={cn('rounded-xl border border-border bg-card p-3 text-xs space-y-2.5', className)}
    >
      {message ? (
        <p className="flex items-center gap-2 font-medium text-foreground">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-success" aria-hidden="true" />
          {message}
        </p>
      ) : null}
      <p className="flex items-start gap-2 text-foreground">
        {scheduled ? (
          <BellRing className="mt-0.5 w-4 h-4 shrink-0 text-primary" aria-hidden="true" />
        ) : (
          <BellOff className="mt-0.5 w-4 h-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
        <span>{status.text}</span>
      </p>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-6">
        <button
          type="button"
          onClick={() => downloadSubscriptionIcs(subscription)}
          className="inline-flex items-center gap-1.5 min-h-[44px] font-semibold text-foreground underline underline-offset-4 cursor-pointer"
        >
          <CalendarPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
          Download calendar event (.ics)
        </button>
        {!user ? (
          <Link
            href="/login"
            className="inline-flex items-center min-h-[44px] font-semibold text-foreground underline underline-offset-4"
          >
            Sign in to set up reminders
          </Link>
        ) : null}
      </div>
      <p className="pl-6 text-muted-foreground">
        Open the file to add &ldquo;{event.title}&rdquo; on {format(parseISO(event.date), 'EEE d MMM yyyy')}
        {event.repeats ? ', repeating each time it renews,' : ''} to your calendar app, with an alert the day before.
      </p>
    </div>
  );
}
