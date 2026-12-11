import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';

// The reminder logic is tested at src/lib/reminders/*. Here: auth and wiring only.
const sendDueReminders = vi.fn();
vi.mock('@/lib/reminders/dispatch', () => ({ sendDueReminders: (...a: unknown[]) => sendDueReminders(...a) }));
vi.mock('@/lib/reminders/adapters', () => ({
  supabaseSentLog: () => ({}),
  pushChannel: { name: 'push' },
  emailChannel: { name: 'email' },
}));
vi.mock('@/lib/services/emailService', () => ({ emailProvider: () => 'gmail' }));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({}) }));

const call = (headers: Record<string, string>) =>
  import('./route').then(({ GET }) => GET(new NextRequest('https://sweep.test/api/cron/reminders', { headers })));

describe('/api/cron/reminders', () => {
  beforeEach(() => {
    vi.stubEnv('CRON_SECRET', 's3cret');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://x.supabase.co');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'service');
    sendDueReminders.mockReset().mockResolvedValue({ users: 1 });
  });
  afterEach(() => vi.unstubAllEnvs());

  it('refuses calls without the cron secret', async () => {
    expect((await call({})).status).toBe(401);
    expect(sendDueReminders).not.toHaveBeenCalled();
  });

  it('sends through push and email when an email provider is set up', async () => {
    const res = await call({ authorization: 'Bearer s3cret' });
    expect(await res.json()).toEqual({ users: 1 });
    expect(sendDueReminders.mock.calls[0][0].channels.map((c: { name: string }) => c.name)).toEqual(['push', 'email']);
  });
});
