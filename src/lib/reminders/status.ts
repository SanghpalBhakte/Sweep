// Reminder status: will Sweep actually remind this person about this subscription?
// Pure, so the add form, the saved notice and tests all say the same thing. It only
// says "scheduled" when a Channel is known to work; anything less is said plainly.
import { describeReminderDays, type ReminderPreferences } from './preferences';

export type ReminderKind = 'renewal' | 'trial';

export interface ReminderChannels {
  /** This device has push turned on (NotificationContext.isPushSubscribed). */
  thisDevice: boolean;
  /** The person's other devices with push turned on. A Channel belongs to the person, not the browser. */
  otherDevices: number;
  /** The server can send email (GET /api/email/test) and the person has an address. */
  email: boolean;
}

export type ReminderStatusCode = 'guest' | 'off' | 'kind_off' | 'no_channel' | 'scheduled';

export interface ReminderStatus {
  state: ReminderStatusCode;
  text: string;
}

export function reminderStatus(input: {
  signedIn: boolean;
  prefs: ReminderPreferences;
  channels: ReminderChannels;
  kind: ReminderKind;
  /** This subscription's Reminder days. */
  days: number[];
}): ReminderStatus {
  const { signedIn, prefs, channels, kind, days } = input;
  const what = kind === 'trial' ? 'this trial ends' : 'this renews';

  if (!signedIn) {
    return {
      state: 'guest',
      text: `Sweep won't remind you before ${what}. Sign in to set up reminders, or add it to your calendar.`,
    };
  }
  if (!prefs.enabled) {
    return { state: 'off', text: `Reminders are off in Settings, so Sweep won't remind you before ${what}.` };
  }
  if (kind === 'trial' ? !prefs.trials : !prefs.renewals) {
    return {
      state: 'kind_off',
      text: `${kind === 'trial' ? 'Trial' : 'Renewal'} reminders are off in Settings, so Sweep won't remind you before ${what}.`,
    };
  }
  const via = [pushWhere(channels), channels.email && 'by email'].filter(Boolean) as string[];
  if (via.length === 0) {
    return {
      state: 'no_channel',
      text: `Reminders are on, but no phone or email is set up yet. Turn one on in Settings.`,
    };
  }
  const when = kind === 'trial' ? describeReminderDays(days).replace('renewal day', 'the day it ends') : describeReminderDays(days);
  return { state: 'scheduled', text: `Reminder ${when}, ${via.join(' and ')}.` };
}

/** Where push reminders go: "on this device", "on your other device", "on 3 of your devices"... */
function pushWhere({ thisDevice, otherDevices }: ReminderChannels): string | null {
  const others = Math.max(0, otherDevices);
  if (thisDevice && others === 0) return 'on this device';
  if (thisDevice) return `on this device and ${others} other${others === 1 ? '' : 's'}`;
  if (others === 1) return 'on your other device';
  if (others > 1) return `on ${others} of your devices`;
  return null;
}
