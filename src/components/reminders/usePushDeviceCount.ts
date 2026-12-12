'use client';

import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

/**
 * How many devices this person has push turned on for, across all their browsers.
 * 0 while loading, for a Guest, or when it can't be read: never more than is known.
 */
export function usePushDeviceCount(userId: string | undefined): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    setCount(0);
    if (!userId) return;
    const supabase = createClient();
    if (!supabase) return;
    let live = true;
    supabase
      .from('push_subscriptions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .then(({ count: n, error }) => {
        if (live && !error) setCount(n ?? 0);
      });
    return () => {
      live = false;
    };
  }, [userId]);
  return count;
}
