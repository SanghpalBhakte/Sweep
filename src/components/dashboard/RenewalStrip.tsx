'use client';

import React, { useMemo } from 'react';
import type { Subscription } from '@/lib/types';
import { upcomingCharges, type CostView } from '@/lib/subscriptions/cost';

const SPAN_DAYS = 30;

const TICKS = [
  { day: 0, label: 'Today' },
  { day: 7, label: '1 wk' },
  { day: 14, label: '2 wk' },
  { day: 21, label: '3 wk' },
  { day: 30, label: '30 d' },
];

// The next 30 days on one line: a dot for every Charge, bigger dot = bigger charge.
export function RenewalStrip({ subscriptions, view }: { subscriptions: Subscription[]; view: CostView }) {
  const items = useMemo(() => upcomingCharges(subscriptions, SPAN_DAYS, view), [subscriptions, view]);
  if (items.length === 0) return null;

  const max = Math.max(...items.map((i) => i.amount), 1);
  const week = items.filter((i) => i.days <= 7).length;
  const label = `${items.length} charge${items.length === 1 ? '' : 's'} in the next 30 days, ${week} of them this week`;

  return (
    <div className="mt-5">
      <div className="flex items-baseline justify-between">
        <p className="ink-label">Next 30 days</p>
        <p className="flex items-center gap-3 font-mono text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <i aria-hidden="true" className="inline-block h-2 w-2 rounded-full" style={{ background: 'hsl(var(--ring))' }} />
            this week
          </span>
          <span className="inline-flex items-center gap-1">
            <i aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-foreground" />
            later
          </span>
        </p>
      </div>

      <div role="img" aria-label={label} className="mx-5 mt-2">
        <div className="relative h-10">
          <div className="absolute inset-x-0 top-1/2 border-t-[1.5px] border-dashed border-foreground/35" />
          {TICKS.map((t) => (
            <span
              key={t.day}
              aria-hidden="true"
              className="absolute top-1/2 h-2 w-px -translate-y-1/2 bg-foreground/45"
              style={{ left: `${(t.day / 30) * 100}%` }}
            />
          ))}
          {items.map((i) => {
            const size = 9 + Math.round(9 * Math.sqrt(i.amount / max));
            return (
              <span
                key={`${i.subscription.id}-${i.date}`}
                title={i.subscription.name}
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-card"
                style={{
                  left: `${(Math.min(SPAN_DAYS, i.days) / SPAN_DAYS) * 100}%`,
                  width: size,
                  height: size,
                  background: i.days <= 7 ? 'hsl(var(--ring))' : 'hsl(var(--foreground))',
                }}
              />
            );
          })}
        </div>
        <div className="relative h-4" aria-hidden="true">
          {TICKS.map((t, idx) => (
            <span
              key={t.day}
              className={
                'absolute whitespace-nowrap font-mono text-[11px] uppercase tracking-wider text-muted-foreground ' +
                (idx === 0 ? '' : idx === TICKS.length - 1 ? '-translate-x-full' : '-translate-x-1/2')
              }
              style={{ left: `${(t.day / 30) * 100}%` }}
            >
              {t.label}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
