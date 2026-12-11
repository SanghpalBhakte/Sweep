// Sends the reminders that are due right now through every channel that can
// reach each person (phone push, email). Storage and delivery come in as
// adapters: Supabase, web-push and email in production, in-memory fakes in tests.
import { formatCurrency } from '@/lib/utils/currency';
import { dueReminders, type DueReminder, type ReminderProfile, type ReminderSub } from './schedule';

export type ChannelName = 'push' | 'email';

export interface Recipient {
  userId: string;
  email: string | null;
  hasDevice: boolean;
  profile: ReminderProfile | null;
  subs: ReminderSub[];
}

/** Where we record what went out, so each reminder reaches each channel once. */
export interface SentLog {
  /** Everyone who might get a reminder, with their active subscriptions. */
  loadRecipients(): Promise<Recipient[]>;
  /** Claim before sending. Returns a claim id, or null when it was already sent. Throws if the log can't be written. */
  claim(userId: string, r: DueReminder, channel: ChannelName): Promise<string | null>;
  /** Give a claim back after a failed send, so the next run tries again. */
  release(claimId: string): Promise<void>;
}

export interface Channel {
  name: ChannelName;
  reaches(recipient: Recipient): boolean;
  send(recipient: Recipient, r: DueReminder, price: string): Promise<{ ok: boolean; cleaned?: number }>;
}

type Counts = Record<ChannelName, number>;
export interface DispatchResult {
  users: number;
  due: number;
  sent: Counts;
  skipped: Counts;
  failed: Counts;
  cleaned: number;
}

const zero = (): Counts => ({ push: 0, email: 0 });

export async function sendDueReminders(deps: { log: SentLog; channels: Channel[]; now: Date }): Promise<DispatchResult> {
  const { log, channels, now } = deps;
  const result: DispatchResult = { users: 0, due: 0, sent: zero(), skipped: zero(), failed: zero(), cleaned: 0 };

  for (const recipient of await log.loadRecipients()) {
    const open = channels.filter((c) => c.reaches(recipient));
    if (open.length === 0) continue;
    result.users++;

    const due = dueReminders(recipient.subs, recipient.profile, now);
    result.due += due.length;

    for (const r of due) {
      const price = formatCurrency(r.sub.amount, r.sub.currency || 'INR');
      for (const channel of open) {
        let claimId: string | null;
        try {
          claimId = await log.claim(recipient.userId, r, channel.name);
        } catch {
          result.failed[channel.name]++;
          continue;
        }
        if (!claimId) {
          result.skipped[channel.name]++;
          continue;
        }

        let sent: { ok: boolean; cleaned?: number };
        try {
          sent = await channel.send(recipient, r, price);
        } catch {
          sent = { ok: false };
        }
        result.cleaned += sent.cleaned || 0;
        if (sent.ok) {
          result.sent[channel.name]++;
        } else {
          // Busy push service, mail provider down: give it back for the next hourly run
          await log.release(claimId);
          result.failed[channel.name]++;
        }
      }
    }
  }
  return result;
}
