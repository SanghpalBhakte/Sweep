'use client';

import { Button } from '@/components/ui/Button';
import type { useBringIn } from './useBringIn';

type BringIn = ReturnType<typeof useBringIn>;

const names = (subs: { name: string }[]) => subs.map((s) => s.name).join(', ');

/** The Bring in question and its result, shared by the sign-in offer and Settings. */
export function BringInPanel({ bring, onNotNow }: { bring: BringIn; onNotNow?: () => void }) {
  const { plan, guestSubs, running, result, error, run } = bring;

  if (result) {
    return (
      <div className="space-y-1 text-sm" role="status">
        {result.added.length > 0 ? (
          <p>
            Brought {result.added.length} subscription{result.added.length === 1 ? '' : 's'} into your account.
          </p>
        ) : null}
        {result.skipped.length > 0 ? (
          <p className="text-xs text-muted-foreground">Already in your account, so left out: {names(result.skipped)}.</p>
        ) : null}
        {result.failed.length > 0 ? (
          <p className="text-xs text-danger">
            {names(result.failed)} didn&apos;t save. Nothing was removed from this browser; try again from Settings.
          </p>
        ) : null}
      </div>
    );
  }

  const n = guestSubs.length;
  return (
    <div className="space-y-2">
      <p className="text-sm text-foreground">
        Bring your {n} subscription{n === 1 ? '' : 's'} from this browser into your account? Then Sweep can remind
        you about {n === 1 ? 'it' : 'them'}.
      </p>
      {plan.skipped.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          Already in your account, so not copied: {names(plan.skipped)}.
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Once every copy is saved, this browser&apos;s Guest list is cleared
        {plan.skipped.length > 0 ? ', including the ones not copied' : ''}.
      </p>
      {error ? (
        <p className="text-xs text-danger">Something went wrong. Nothing was removed from this browser; try again.</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="primary" disabled={running} onClick={run}>
          {running ? 'Bringing in…' : plan.toCopy.length > 0 ? `Bring in ${plan.toCopy.length}` : 'Bring in'}
        </Button>
        {onNotNow ? (
          <Button size="sm" variant="ghost" disabled={running} onClick={onNotNow}>
            Not now
          </Button>
        ) : null}
      </div>
    </div>
  );
}
