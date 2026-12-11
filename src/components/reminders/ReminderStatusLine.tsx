'use client';

import { BellOff, BellRing } from 'lucide-react';
import type { ReminderKind } from '@/lib/reminders/status';
import { useReminderStatus } from './useReminderStatus';

/** One line under a date: will Sweep remind about this, before it is even saved? */
export function ReminderStatusLine({ kind, days }: { kind: ReminderKind; days: number[] }) {
  const status = useReminderStatus(kind, days);
  const Icon = status.state === 'scheduled' ? BellRing : BellOff;
  return (
    <p className="flex items-start gap-2 text-xs text-muted-foreground" data-testid="reminder-status">
      <Icon className="mt-0.5 w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{status.text}</span>
    </p>
  );
}
