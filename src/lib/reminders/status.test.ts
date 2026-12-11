import { describe, expect, it } from 'vitest';
import { reminderStatus, type ReminderChannels } from './status';
import type { ReminderPreferences } from './preferences';

const on: ReminderPreferences = { enabled: true, renewals: true, trials: true, days: [3, 1] };
const none: ReminderChannels = { push: false, email: false };

const status = (over: Partial<Parameters<typeof reminderStatus>[0]> = {}) =>
  reminderStatus({ signedIn: true, prefs: on, channels: none, kind: 'renewal', days: [3, 1], ...over });

describe('reminderStatus', () => {
  it('tells a Guest that Sweep will not remind them', () => {
    const s = status({ signedIn: false, kind: 'trial', channels: { push: true, email: true } });
    expect(s.state).toBe('guest');
    expect(s.text).toBe(
      "Sweep won't remind you before this trial ends. Sign in to set up reminders, or add it to your calendar."
    );
  });

  it('says so when reminders are off', () => {
    expect(status({ prefs: { ...on, enabled: false }, channels: { push: true, email: true } }).state).toBe('off');
  });

  it('says so when only this kind of reminder is off', () => {
    const s = status({ prefs: { ...on, trials: false }, kind: 'trial', channels: { push: true, email: false } });
    expect(s.state).toBe('kind_off');
    expect(s.text).toMatch(/^Trial reminders are off/);
    expect(status({ prefs: { ...on, trials: false }, kind: 'renewal', channels: { push: true, email: false } }).state).toBe(
      'scheduled'
    );
  });

  it('never claims a reminder without a working Channel', () => {
    const s = status();
    expect(s.state).toBe('no_channel');
    expect(s.text).not.toMatch(/^Reminder /);
  });

  it('names the days and the Channels when one works', () => {
    expect(status({ channels: { push: true, email: false } }).text).toBe('Reminder 3 and 1 days before, on this device.');
    expect(status({ channels: { push: false, email: true }, days: [7] }).text).toBe('Reminder 7 days before, by email.');
    expect(status({ channels: { push: true, email: true }, kind: 'trial', days: [1, 0] }).text).toBe(
      'Reminder 1 day before, and on the day it ends, on this device and by email.'
    );
  });
});
