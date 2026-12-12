'use client';

import { useState } from 'react';
import { BringInPanel } from './BringInPanel';
import { useBringIn } from './useBringIn';

/**
 * Asked once per account on this browser, the first time someone signs in where a Guest
 * saved subscriptions (ADR 0001). Never copies anything without a yes.
 */
export function BringInOffer() {
  const bring = useBringIn();
  const [closed, setClosed] = useState(false);
  const offering = bring.ready && !bring.asked && bring.guestSubs.length > 0;
  const showing = !closed && (offering || bring.running || bring.result);
  if (!showing) return null;

  return (
    <div
      role="dialog"
      aria-label="Bring in subscriptions from this browser"
      className="fixed z-50 inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:inset-x-auto md:right-6 md:bottom-6 md:w-[24rem] rounded-xl border border-border bg-background p-4 shadow-lg"
    >
      <BringInPanel
        bring={bring}
        onNotNow={() => {
          bring.dismiss();
          setClosed(true);
        }}
      />
      {bring.result ? (
        <button
          type="button"
          className="mt-2 text-xs font-semibold underline underline-offset-4 min-h-[44px]"
          onClick={() => setClosed(true)}
        >
          Close
        </button>
      ) : null}
    </div>
  );
}
