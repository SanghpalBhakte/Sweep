// Server only. The real adapters behind sendDueReminders: Supabase for the
// sent log, web-push for phones, Gmail/Resend for email.
import type { SupabaseClient } from '@supabase/supabase-js';
import { sendWebPushToUser } from '@/lib/services/serverPushService';
import { sendEmail } from '@/lib/services/emailService';
import { rollForwardRenewalDate } from '@/lib/utils/dates';
import { buildPushPayload, type ReminderProfile, type ReminderSub } from './schedule';
import { reminderEmail } from './email';
import type { Channel, Recipient, SentLog } from './dispatch';

const PROFILE_FIELDS = 'id, email, notifications_enabled, notify_renewals, notify_trials, default_reminder_days, timezone';
const SUB_FIELDS =
  'id, user_id, name, amount, currency, billing_cycle, custom_interval_days, next_renewal_date, is_trial, trial_end_date, status, reminder_offsets, cancel_url';

type ProfileRow = ReminderProfile & { id: string; email: string | null };

/**
 * reminders_sent, read with the service role key (the cron has no user session).
 * With emailOn, everyone with an email address is a recipient; otherwise only
 * people with a phone or browser turned on for push.
 */
export function supabaseSentLog(db: SupabaseClient, opts: { emailOn: boolean }): SentLog {
  return {
    async loadRecipients(): Promise<Recipient[]> {
      const { data: devices, error: devErr } = await db.from('push_subscriptions').select('user_id');
      if (devErr) throw new Error(devErr.message);
      const withDevice = new Set((devices || []).map((d) => d.user_id as string));

      const profiles = new Map<string, ProfileRow>();
      if (withDevice.size) {
        const { data, error } = await db.from('profiles').select(PROFILE_FIELDS).in('id', [...withDevice]);
        // Without profiles we can't tell who turned reminders off, so send nothing
        if (error) throw new Error(error.message);
        for (const p of (data || []) as ProfileRow[]) profiles.set(p.id, p);
      }
      if (opts.emailOn) {
        const { data, error } = await db.from('profiles').select(PROFILE_FIELDS).not('email', 'is', null);
        if (error) throw new Error(error.message);
        for (const p of (data || []) as ProfileRow[]) profiles.set(p.id, p);
      }

      const userIds = [...new Set([...withDevice, ...profiles.keys()])];
      if (userIds.length === 0) return [];

      const { data: subs, error: subErr } = await db
        .from('subscriptions')
        .select(SUB_FIELDS)
        .in('user_id', userIds)
        .eq('status', 'active');
      if (subErr) throw new Error(subErr.message);
      await saveRolledRenewalDates(db, (subs || []) as ReminderSub[]);

      return userIds.map((userId) => {
        const profile = profiles.get(userId) || null;
        return {
          userId,
          email: profile?.email || null,
          hasDevice: withDevice.has(userId),
          profile,
          subs: ((subs || []) as ReminderSub[]).filter((s) => s.user_id === userId),
        };
      });
    },

    async claim(userId, r, channel) {
      // The unique key means only one run (pg_cron, Vercel backup or manual) wins.
      const { data, error } = await db
        .from('reminders_sent')
        .upsert(
          { user_id: userId, subscription_id: r.sub.id, kind: r.kind, target_date: r.targetDate, channel },
          { onConflict: 'subscription_id,kind,target_date,channel', ignoreDuplicates: true }
        )
        .select('id');
      if (error) throw new Error(error.message);
      return data && data.length ? (data[0].id as string) : null;
    },

    async release(claimId) {
      await db.from('reminders_sent').delete().eq('id', claimId);
    },
  };
}

/**
 * Renewal dates that already passed move to the next cycle and are saved, so the
 * app, totals and the next reminder all see the real date. Updates the rows in place.
 */
async function saveRolledRenewalDates(db: SupabaseClient, subs: ReminderSub[]): Promise<void> {
  for (const sub of subs) {
    if (sub.is_trial || !sub.next_renewal_date) continue;
    const next = rollForwardRenewalDate(sub.next_renewal_date, sub.billing_cycle, sub.custom_interval_days);
    if (next === sub.next_renewal_date) continue;
    sub.next_renewal_date = next;
    await db.from('subscriptions').update({ next_renewal_date: next }).eq('id', sub.id).eq('user_id', sub.user_id);
  }
}

export const pushChannel: Channel = {
  name: 'push',
  reaches: (recipient) => recipient.hasDevice,
  async send(recipient, r, price) {
    const push = await sendWebPushToUser(recipient.userId, buildPushPayload(r, price));
    // No device took it (busy push service, 429, 5xx) counts as not sent
    return { ok: push.sent > 0, cleaned: push.cleaned };
  },
};

export const emailChannel: Channel = {
  name: 'email',
  reaches: (recipient) => Boolean(recipient.email),
  async send(recipient, r, price) {
    const { subject, html } = reminderEmail(r, price);
    const sent = await sendEmail({ to: recipient.email!, subject, html });
    if (!sent.ok) console.warn('Reminder email failed:', sent.error);
    return { ok: sent.ok };
  },
};
