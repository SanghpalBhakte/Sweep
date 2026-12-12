'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/context/NotificationContext';
import { useSubscriptions } from '@/context/SubscriptionContext';
import { usePushDeviceCount } from './usePushDeviceCount';
import { reminderPreferences } from '@/lib/reminders/preferences';
import { reminderStatus, type ReminderKind, type ReminderStatus } from '@/lib/reminders/status';

/** Whether this person will really be reminded about a subscription with these days. */
export function useReminderStatus(kind: ReminderKind, days: number[]): ReminderStatus {
  const { user } = useAuth();
  const { profile } = useSubscriptions();
  const { isPushSubscribed } = useNotifications();
  // Push is a Channel of the person: any of their devices counts, not only this one
  const pushDevices = usePushDeviceCount(user?.id);
  const otherDevices = Math.max(0, pushDevices - (isPushSubscribed ? 1 : 0));

  // Email counts only when the server can send it; unknown counts as no
  const [emailWorks, setEmailWorks] = useState(false);
  useEffect(() => {
    if (!user) return;
    let live = true;
    fetch('/api/email/test')
      .then((r) => r.json())
      .then((b) => live && setEmailWorks(Boolean(b.enabled)))
      .catch(() => live && setEmailWorks(false));
    return () => {
      live = false;
    };
  }, [user]);

  return reminderStatus({
    signedIn: Boolean(user),
    prefs: reminderPreferences(profile),
    channels: { thisDevice: isPushSubscribed, otherDevices, email: emailWorks && Boolean(user?.email) },
    kind,
    days,
  });
}
