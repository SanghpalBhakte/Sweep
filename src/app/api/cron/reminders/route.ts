import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { emailProvider } from '@/lib/services/emailService';
import { sendDueReminders, type Channel } from '@/lib/reminders/dispatch';
import { emailChannel, pushChannel, supabaseSentLog } from '@/lib/reminders/adapters';

// Phone and email reminders. Hourly from Supabase pg_cron (see
// 20261028010000_hourly_push_reminders.sql), with the daily Vercel cron at 03:30 UTC
// as a backup. Each person gets each reminder once per channel, from 9 AM in their
// own timezone. A send that fails is given back, so the next hour tries again.
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  // Vercel cron and pg_cron send "Authorization: Bearer <CRON_SECRET>". x-cron-secret is for manual runs.
  return req.headers.get('authorization') === `Bearer ${secret}` || req.headers.get('x-cron-secret') === secret;
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) return new Response('Unauthorized', { status: 401 });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY is not set.' }, { status: 500 });
  }
  const db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  // No email provider is fine: phones still get their reminders.
  const emailOn = Boolean(emailProvider());
  const channels: Channel[] = emailOn ? [pushChannel, emailChannel] : [pushChannel];

  try {
    const result = await sendDueReminders({ log: supabaseSentLog(db, { emailOn }), channels, now: new Date() });
    return NextResponse.json(result);
  } catch (err) {
    console.error('Reminder cron failed:', err);
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Reminder cron failed' }, { status: 500 });
  }
}
