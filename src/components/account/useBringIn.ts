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

/** The Guest subscriptions on this browser, and Bring in for whoever is signed in. */
export function useBringIn() {
  const { user } = useAuth();
  const { subscriptions, isLoading, refresh } = useSubscriptions();
  const [guestSubs, setGuestSubs] = useState<Subscription[]>([]);
  const [asked, setAsked] = useState(true);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<BringInResult | null>(null);

  useEffect(() => {
    if (!user) {
      setGuestSubs([]);
      return;
    }
    setAsked(wasAskedToBringIn(browserStorage, user.id));
    let live = true;
    guestStore(browserStorage)
      .subscriptions()
      .then((subs) => live && setGuestSubs(subs));
    return () => {
      live = false;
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
    markAskedToBringIn(browserStorage, user.id);
    setAsked(true);
    try {
      const done = await bringIn(guestStore(browserStorage), storeFor(user), browserStorage);
      setResult(done);
      if (done.failed.length === 0) setGuestSubs([]);
      await refresh();
    } finally {
      setRunning(false);
    }
  }, [user, refresh]);

  return {
    signedIn: Boolean(user),
    ready: Boolean(user) && !isLoading,
    guestSubs,
    plan,
    asked,
    running,
    result,
    run,
    dismiss,
  };
}
