'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useSubscriptions } from '@/context/SubscriptionContext';
import type { Subscription } from '@/lib/types';
import { storeFor } from '@/lib/subscriptions/store';
import { guestStore } from '@/lib/subscriptions/store/guest';
import { browserStorage } from '@/lib/subscriptions/store/storage';
import {
  bringIn,
  markAskedToBringIn,
  planBringIn,
  wasAskedToBringIn,
  type BringInResult,
} from '@/lib/subscriptions/bringIn';

// The sign-in offer and the Settings card each use this hook: one run at a time between
// them, and an event so both show the same Guest list and result afterwards.
const DONE_EVENT = 'sweep:bring-in-done';
let inFlight: Promise<BringInResult> | null = null;

/** The Guest subscriptions on this browser, and Bring in for whoever is signed in. */
export function useBringIn() {
  const { user } = useAuth();
  const { subscriptions, isLoading, refresh } = useSubscriptions();
  const [guestSubs, setGuestSubs] = useState<Subscription[]>([]);
  const [asked, setAsked] = useState(true);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<BringInResult | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!user) {
      setGuestSubs([]);
      return;
    }
    let live = true;
    const load = () => {
      setAsked(wasAskedToBringIn(browserStorage, user.id));
      guestStore(browserStorage)
        .subscriptions()
        .then((subs) => live && setGuestSubs(subs));
    };
    const onDone = (e: Event) => {
      if (live) setResult((e as CustomEvent<BringInResult>).detail);
      load();
    };
    load();
    window.addEventListener(DONE_EVENT, onDone);
    return () => {
      live = false;
      window.removeEventListener(DONE_EVENT, onDone);
    };
  }, [user]);

  // What would be copied, against the account as it stands
  const plan = useMemo(() => planBringIn(guestSubs, subscriptions), [guestSubs, subscriptions]);

  const dismiss = useCallback(() => {
    if (!user) return;
    markAskedToBringIn(browserStorage, user.id);
    setAsked(true);
  }, [user]);

  const run = useCallback(async () => {
    if (!user) return;
    setRunning(true);
    setError(false);
    markAskedToBringIn(browserStorage, user.id);
    setAsked(true);
    try {
      // A second click, or the other copy of this panel, waits for the same run
      inFlight ??= bringIn(guestStore(browserStorage), storeFor(user), browserStorage).finally(() => {
        inFlight = null;
      });
      const done = await inFlight;
      window.dispatchEvent(new CustomEvent(DONE_EVENT, { detail: done }));
      await refresh();
    } catch (err) {
      console.error('Bring in failed:', err);
      setError(true);
    } finally {
      setRunning(false);
    }
  }, [user, refresh]);

  return {
    ready: Boolean(user) && !isLoading,
    guestSubs,
    plan,
    asked,
    running,
    result,
    error,
    run,
    dismiss,
  };
}
