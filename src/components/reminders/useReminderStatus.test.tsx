// The status line wired to the real hook, with the app's contexts mocked: what a person
// would read under the date, signed in or not. Nothing is sent; delivery isn't tested here.
import React from 'react';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Profile } from '@/lib/types';

const state = {
  user: null as null | { id: string; email: string },
  profile: null as Partial<Profile> | null,
  isPushSubscribed: false,
  pushDevices: 0,
};

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock('@/context/SubscriptionContext', () => ({ useSubscriptions: () => ({ profile: state.profile }) }));
vi.mock('@/context/NotificationContext', () => ({
  useNotifications: () => ({ isPushSubscribed: state.isPushSubscribed }),
}));

vi.mock('./usePushDeviceCount', () => ({ usePushDeviceCount: () => state.pushDevices }));

const { ReminderStatusLine } = await import('./ReminderStatusLine');

const line = (kind: 'renewal' | 'trial' = 'renewal') =>
  renderToString(<ReminderStatusLine kind={kind} days={[3, 1]} />)
    .replace(/<[^>]+>/g, '')
    .replace(/&#x27;/g, "'");

describe('ReminderStatusLine', () => {
  beforeEach(() => {
    state.user = null;
    state.profile = null;
    state.isPushSubscribed = false;
    state.pushDevices = 0;
  });

  it('counts push turned on for another of their devices', () => {
    state.user = { id: 'u1', email: 'dummy@example.test' };
    state.pushDevices = 1;
    expect(line()).toBe('Reminder 3 and 1 days before, on your other device.');
  });

  it('does not count this device twice', () => {
    state.user = { id: 'u1', email: 'dummy@example.test' };
    state.isPushSubscribed = true;
    state.pushDevices = 2;
    expect(line()).toBe('Reminder 3 and 1 days before, on this device and 1 other.');
  });

  it('tells a Guest to sign in, even on a device with push', () => {
    state.isPushSubscribed = true;
    expect(line('trial')).toBe(
      "Sweep won't remind you before this trial ends. Sign in to set up reminders, or add it to your calendar."
    );
  });

  it('says reminders are off when the signed-in person turned them off', () => {
    state.user = { id: 'u1', email: 'dummy@example.test' };
    state.profile = { notifications_enabled: false };
    state.isPushSubscribed = true;
    expect(line()).toBe("Reminders are off in Settings, so Sweep won't remind you before this renews.");
  });

  it('says trial reminders are off when only those are', () => {
    state.user = { id: 'u1', email: 'dummy@example.test' };
    state.profile = { notify_trials: false };
    state.isPushSubscribed = true;
    expect(line('trial')).toMatch(/^Trial reminders are off in Settings/);
  });

  it('names the device when push is on', () => {
    state.user = { id: 'u1', email: 'dummy@example.test' };
    state.isPushSubscribed = true;
    expect(line()).toBe('Reminder 3 and 1 days before, on this device.');
  });

  it('does not claim a reminder before any Channel is known to work', () => {
    // Email is checked after mount; until then it counts as not working
    state.user = { id: 'u1', email: 'dummy@example.test' };
    expect(line()).toBe('Reminders are on, but no phone or email is set up yet. Turn one on in Settings.');
  });
});
