'use client';

// Reminder preferences in Settings: whether and when to be reminded, plus the
// Channels (phone, email) this device or account can use.
import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useNotifications } from '@/context/NotificationContext';
import { useSubscriptions } from '@/context/SubscriptionContext';
import { isIosNotInstalled } from '@/components/pwa/IosInstallTip';
import { Button, ButtonLink } from '@/components/ui/Button';
import { formatReminderHour } from '@/lib/reminders/schedule';
import {
  REMINDER_DAY_CHOICES,
  describeReminderDays,
  onOtherDays,
  preferencesToProfile,
  reminderDayLabel,
  reminderPreferences,
  toggleReminderDay,
  type ReminderPreferences,
} from '@/lib/reminders/preferences';
import type { Subscription } from '@/lib/types';
import { cn } from '@/lib/utils/cn';

/**
 * The reminder choices being edited in Settings. Until the person changes
 * something, they follow the saved profile, so a profile that loads late is
 * never overwritten with defaults.
 */
export function useReminderDraft() {
  const { profile, subscriptions, updateSubscription } = useSubscriptions();
  const [edited, setEdited] = useState<ReminderPreferences | null>(null);
  const [daysChanged, setDaysChanged] = useState(false);
  const [offer, setOffer] = useState<{ days: number[]; subs: Subscription[] } | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const [applyStatus, setApplyStatus] = useState<string | null>(null);
  const prefs = edited ?? reminderPreferences(profile);

  return {
    prefs,
    /** The profile fields to save along with the rest of Settings. */
    profileFields: preferencesToProfile(prefs),
    set(updates: Partial<ReminderPreferences>) {
      setEdited({ ...prefs, ...updates });
    },
    toggleDay(day: number) {
      setEdited({ ...prefs, days: toggleReminderDay(prefs.days, day) });
      setDaysChanged(true);
      setOffer(null);
      setApplyStatus(null);
    },
    /** Call once profileFields are saved. Offers new days to subscriptions on other days. */
    saved() {
      const subs = daysChanged ? onOtherDays(subscriptions, prefs.days) : [];
      setOffer(subs.length ? { days: prefs.days, subs } : null);
      setEdited(null);
      setDaysChanged(false);
    },
    offer,
    isApplying,
    applyStatus,
    async applyToAll() {
      if (!offer) return;
      setIsApplying(true);
      let done = 0;
      try {
        for (const sub of offer.subs) {
          await updateSubscription(sub.id, { reminder_offsets: offer.days });
          done += 1;
        }
        setApplyStatus(done === 1 ? 'Updated 1 subscription.' : `Updated ${done} subscriptions.`);
        setOffer(null);
      } catch (err) {
        const reason = err instanceof Error ? err.message : 'Something went wrong.';
        setApplyStatus(`Updated ${done} of ${offer.subs.length}. ${reason}`);
        setOffer({ ...offer, subs: offer.subs.slice(done) });
      } finally {
        setIsApplying(false);
      }
    },
    dismissOffer() {
      setOffer(null);
    },
  };
}

export type ReminderDraft = ReturnType<typeof useReminderDraft>;

export function ReminderSettings({ draft }: { draft: ReminderDraft }) {
  const { user, isConfigured } = useAuth();
  const {
    isPushSupported,
    isPushSubscribed,
    enablePushNotifications,
    disablePushNotifications,
    sendTestPushNotification,
    openReminderGuide,
  } = useNotifications();

  // Checked after mount so the server render and the first client render match
  const [iosNeedsInstall, setIosNeedsInstall] = useState(false);
  useEffect(() => setIosNeedsInstall(isIosNotInstalled()), []);

  const [pushActionStatus, setPushActionStatus] = useState<string | null>(null);
  const [isPushLoading, setIsPushLoading] = useState(false);
  const [isTestPushLoading, setIsTestPushLoading] = useState(false);

  const [emailEnabled, setEmailEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    if (!user || !isConfigured) return;
    fetch('/api/email/test')
      .then((r) => r.json())
      .then((b) => setEmailEnabled(Boolean(b.enabled)))
      .catch(() => setEmailEnabled(null));
  }, [user, isConfigured]);

  const [isEmailTesting, setIsEmailTesting] = useState(false);
  const [emailTestStatus, setEmailTestStatus] = useState<string | null>(null);
  const handleTestEmail = async () => {
    setIsEmailTesting(true);
    setEmailTestStatus(null);
    try {
      const res = await fetch('/api/email/test', { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      setEmailTestStatus(
        res.ok
          ? `Sent to ${body.to}. Check your inbox (and spam, the first time).`
          : body.error || 'Could not send the test email.'
      );
    } catch {
      setEmailTestStatus('Could not reach the server. Try again.');
    } finally {
      setIsEmailTesting(false);
    }
  };

  const handleTestPush = async () => {
    setIsTestPushLoading(true);
    setPushActionStatus(null);
    const res = await sendTestPushNotification();
    setPushActionStatus(res.success ? 'Sent. It should show up in a few seconds.' : res.error || 'Could not send the test.');
    setIsTestPushLoading(false);
  };

  const handleTogglePush = async () => {
    setIsPushLoading(true);
    setPushActionStatus(null);
    try {
      if (isPushSubscribed) {
        const res = await disablePushNotifications();
        if (res.success) {
          setPushActionStatus('Turned off. This phone will not get reminders.');
        } else {
          setPushActionStatus(res.error || 'Failed to disable push alerts.');
        }
      } else {
        const res = await enablePushNotifications();
        if (res.success) {
          setPushActionStatus('Turned on. This device will get reminders.');
        } else {
          setPushActionStatus(res.error || 'Permission not granted or push unavailable.');
        }
      }
    } catch (err) {
      setPushActionStatus(err instanceof Error ? err.message : 'Error updating push status.');
    } finally {
      setIsPushLoading(false);
    }
  };

  return (
    <div className="space-y-3 pt-3 border-t border-border/60">
      <div className="flex items-center justify-between">
        <div>
          <span className="text-xs font-semibold text-foreground block">
            Renewal & trial alerts
          </span>
          <span className="text-[11px] text-muted-foreground">
            Get a reminder before you are charged.
          </span>
        </div>
      </div>

      <div className="space-y-2.5 pt-1">
        <label className="flex items-center gap-2.5 max-md:min-h-[44px] text-xs text-foreground cursor-pointer">
          <input
            type="checkbox"
            checked={draft.prefs.renewals}
            onChange={(e) => draft.set({ renewals: e.target.checked })}
            className="w-5 h-5 md:w-4 md:h-4 rounded text-primary border-border accent-primary"
          />
          <span>Remind me before a subscription renews</span>
        </label>

        <label className="flex items-center gap-2.5 max-md:min-h-[44px] text-xs text-foreground cursor-pointer">
          <input
            type="checkbox"
            checked={draft.prefs.trials}
            onChange={(e) => draft.set({ trials: e.target.checked })}
            className="w-5 h-5 md:w-4 md:h-4 rounded text-primary border-border accent-primary"
          />
          <span>Remind me before a free trial ends</span>
        </label>
      </div>

      {/* Reminder Offset Chips */}
      <fieldset className="space-y-2 pt-2">
        <legend className="text-[11px] font-medium text-muted-foreground mb-2">
          When to remind me about new subscriptions
        </legend>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
          {REMINDER_DAY_CHOICES.map((day) => {
            const isSelected = draft.prefs.days.includes(day);
            return (
              <button
                key={day}
                type="button"
                aria-pressed={isSelected}
                onClick={() => draft.toggleDay(day)}
                className={cn(
                  'inline-flex items-center justify-center gap-1.5 px-3 py-1.5 max-md:min-h-[44px] rounded-full border text-xs font-medium transition-colors cursor-pointer',
                  isSelected
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border text-foreground hover:bg-surface'
                )}
              >
                {isSelected ? <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" /> : null}
                {reminderDayLabel(day)}
              </button>
            );
          })}
        </div>
      </fieldset>

      {/* After new days are saved: subscriptions keep their own days unless asked */}
      {draft.offer ? (
        <div className="rounded-lg border border-border/60 bg-surface p-3 space-y-2" role="status">
          <p className="text-xs text-foreground">
            {draft.offer.subs.length === 1
              ? '1 subscription reminds you on other days.'
              : `${draft.offer.subs.length} subscriptions remind you on other days.`}{' '}
            Remind you {describeReminderDays(draft.offer.days)} for{' '}
            {draft.offer.subs.length === 1 ? 'it' : 'them'} too?
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={draft.applyToAll} isLoading={draft.isApplying} className="text-xs">
              {draft.offer.subs.length === 1 ? 'Use for it too' : `Use for all ${draft.offer.subs.length}`}
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={draft.dismissOffer} className="text-xs">
              Keep their own days
            </Button>
          </div>
        </div>
      ) : null}
      {draft.applyStatus ? <p className="text-[11px] text-muted-foreground">{draft.applyStatus}</p> : null}

      {/* Delivery channels: plain rows, not boxes inside the card */}
      <div className="divide-y divide-border/60 border-t border-border/60 mt-2">
        {!user && isConfigured ? (
          <div className="py-3 space-y-2">
            <div className="min-w-0">
              <span className="text-xs font-medium text-foreground block">
                Reminders need a free account
              </span>
              <span className="text-[11px] text-muted-foreground">
                Email and phone reminders only work when you are signed in. Your
                subscriptions come with you. For now, open a subscription and tap Add to
                calendar.
              </span>
            </div>
            <ButtonLink href="/signup" variant="primary" size="sm" className="text-xs">
              Create a free account
            </ButtonLink>
          </div>
        ) : iosNeedsInstall ? (
          <div className="py-3 space-y-1">
            <span className="text-xs font-medium text-foreground block">Phone reminders</span>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              On iPhone, add Sweep to your Home Screen first, then turn on reminders.
            </p>
          </div>
        ) : isPushSupported ? (
          <div className="py-3 space-y-1.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-xs font-medium text-foreground block">Phone reminders</span>
                <span className="text-[11px] text-muted-foreground">
                  {isPushSubscribed
                    ? `On for this device. Arrives at about ${formatReminderHour()} your time.`
                    : 'Off for this device'}
                </span>
              </div>
              <Button
                type="button"
                variant={isPushSubscribed ? 'outline' : 'primary'}
                size="sm"
                onClick={handleTogglePush}
                isLoading={isPushLoading}
                className="shrink-0"
              >
                {isPushSubscribed ? 'Turn off' : 'Turn on reminders'}
              </Button>
            </div>
            {isPushSubscribed ? (
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleTestPush}
                  isLoading={isTestPushLoading}
                  className="text-xs"
                >
                  Send test reminder
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={openReminderGuide} className="text-xs">
                  Make sure reminders arrive
                </Button>
              </div>
            ) : null}
            {pushActionStatus && (
              <p className="text-[11px] text-muted-foreground">{pushActionStatus}</p>
            )}
          </div>
        ) : (
          <div className="py-3 space-y-1">
            <span className="text-xs font-medium text-foreground block">Phone reminders</span>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              This browser can&apos;t show notifications. Try Chrome, Edge or Firefox.
            </p>
          </div>
        )}

        {/* Test that reminder emails actually arrive */}
        {isConfigured && user ? (
          <div className="py-3 space-y-1.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-xs font-medium text-foreground block">
                  Email reminders{' '}
                  {emailEnabled !== null ? (
                    <span
                      className={cn(
                        'ml-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold',
                        emailEnabled ? 'bg-success-subtle text-success' : 'bg-surface text-muted-foreground'
                      )}
                    >
                      {emailEnabled ? 'On' : 'Off'}
                    </span>
                  ) : null}
                </span>
                <span className="text-[11px] text-muted-foreground truncate block">
                  {emailEnabled === false
                    ? 'Email is not set up on the server yet.'
                    : `Sent to ${user.email}`}
                </span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleTestEmail}
                isLoading={isEmailTesting}
                className="shrink-0"
              >
                Send test
              </Button>
            </div>
            {emailTestStatus && (
              <p className="text-[11px] text-muted-foreground break-words">{emailTestStatus}</p>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
