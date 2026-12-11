import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sendDueReminders, type Channel, type ChannelName, type Recipient, type SentLog } from './dispatch';
import type { ReminderSub } from './schedule';

// In-memory sent log: the second adapter at the seam, beside Supabase.
function memoryLog(recipients: Recipient[]) {
  const rows = new Map<string, string>(); // claim key -> id
  let next = 1;
  const log: SentLog = {
    loadRecipients: async () => recipients,
    claim: async (_userId, r, channel) => {
      const key = `${r.sub.id}|${r.kind}|${r.targetDate}|${channel}`;
      if (rows.has(key)) return null;
      const id = `c${next++}`;
      rows.set(key, id);
      return id;
    },
    release: async (id) => {
      for (const [k, v] of rows) if (v === id) rows.delete(k);
    },
  };
  return { log, rows };
}

function fakeChannel(name: ChannelName, reaches: (r: Recipient) => boolean) {
  const send = vi.fn(async () => ({ ok: true }));
  const channel: Channel = { name, reaches, send };
  return { channel, send };
}

const sub: ReminderSub = {
  id: 's1',
  user_id: 'u1',
  name: 'Netflix',
  amount: 649,
  currency: 'INR',
  billing_cycle: 'monthly',
  custom_interval_days: null,
  next_renewal_date: '2026-10-29',
  is_trial: false,
  trial_end_date: null,
  status: 'active',
  reminder_offsets: [3, 1],
};

const person = (over: Partial<Recipient> = {}): Recipient => ({
  userId: 'u1',
  email: 'a@example.com',
  hasDevice: true,
  profile: { timezone: 'Asia/Kolkata' },
  subs: [sub],
  ...over,
});

const NINE_TEN_IST = new Date('2026-10-26T03:40:00Z');
const TEN_TEN_IST = new Date('2026-10-26T04:40:00Z');

describe('sendDueReminders', () => {
  let push: ReturnType<typeof fakeChannel>;
  let email: ReturnType<typeof fakeChannel>;
  beforeEach(() => {
    push = fakeChannel('push', (r) => r.hasDevice);
    email = fakeChannel('email', (r) => Boolean(r.email));
  });

  it('sends by push and email once, and skips both on the next run', async () => {
    const { log } = memoryLog([person()]);
    const channels = [push.channel, email.channel];

    const first = await sendDueReminders({ log, channels, now: NINE_TEN_IST });
    expect(first).toMatchObject({ users: 1, due: 1, sent: { push: 1, email: 1 } });
    expect(push.send).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1' }), expect.objectContaining({ kind: 'renewal_3d' }), '₹649');

    const second = await sendDueReminders({ log, channels, now: TEN_TEN_IST });
    expect(second).toMatchObject({ sent: { push: 0, email: 0 }, skipped: { push: 1, email: 1 } });
    expect(push.send).toHaveBeenCalledTimes(1);
    expect(email.send).toHaveBeenCalledTimes(1);
  });

  it('gives a failed push back for the next run, while the email stays sent', async () => {
    const { log } = memoryLog([person()]);
    const channels = [push.channel, email.channel];
    push.send.mockResolvedValueOnce({ ok: false });

    expect(await sendDueReminders({ log, channels, now: NINE_TEN_IST })).toMatchObject({
      sent: { push: 0, email: 1 },
      failed: { push: 1, email: 0 },
    });
    expect(await sendDueReminders({ log, channels, now: TEN_TEN_IST })).toMatchObject({
      sent: { push: 1, email: 0 },
      skipped: { push: 0, email: 1 },
    });
  });

  it('treats a channel that throws as a failed send', async () => {
    const { log, rows } = memoryLog([person()]);
    push.send.mockRejectedValueOnce(new Error('network'));
    expect(await sendDueReminders({ log, channels: [push.channel], now: NINE_TEN_IST })).toMatchObject({ failed: { push: 1 } });
    expect(rows.size).toBe(0);
  });

  it('emails people who have no device', async () => {
    const { log } = memoryLog([person({ hasDevice: false })]);
    expect(await sendDueReminders({ log, channels: [push.channel, email.channel], now: NINE_TEN_IST })).toMatchObject({
      sent: { push: 0, email: 1 },
    });
    expect(push.send).not.toHaveBeenCalled();
  });

  it('only pushes when no email channel is set up', async () => {
    const { log } = memoryLog([person()]);
    expect(await sendDueReminders({ log, channels: [push.channel], now: NINE_TEN_IST })).toMatchObject({
      sent: { push: 1, email: 0 },
    });
  });

  it('claims nothing before 9 AM', async () => {
    const { log, rows } = memoryLog([person()]);
    const result = await sendDueReminders({ log, channels: [push.channel, email.channel], now: new Date('2026-10-26T03:00:00Z') });
    expect(result).toMatchObject({ due: 0, sent: { push: 0, email: 0 } });
    expect(rows.size).toBe(0);
  });

  it('counts a claim that cannot be written as failed, without sending', async () => {
    const { log } = memoryLog([person()]);
    log.claim = async () => {
      throw new Error('db down');
    };
    expect(await sendDueReminders({ log, channels: [push.channel], now: NINE_TEN_IST })).toMatchObject({ failed: { push: 1 } });
    expect(push.send).not.toHaveBeenCalled();
  });
});
