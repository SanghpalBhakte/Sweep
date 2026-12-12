'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useSubscriptions } from '@/context/SubscriptionContext';
import { SubscriptionList } from '@/components/subscriptions/SubscriptionList';
import { ButtonLink } from '@/components/ui/Button';
import { Plus, UploadCloud } from 'lucide-react';
import { formatCurrency, formatMoney } from '@/lib/utils/currency';
import { AppErrorBoundary } from '@/lib/errors/AppErrorBoundary';
import { SubscriptionScreenErrorFallback } from '@/lib/errors/SubscriptionScreenErrorFallback';
import { SavedReminderNotice } from '@/components/reminders/SavedReminderNotice';

/**
 * After a save from the add form or quick add (?saved=<id>): once, say whether Sweep
 * will remind about it. Reads the search params, so it also shows when already on this page.
 */
function JustSavedNotice() {
  const params = useSearchParams();
  const { subscriptions } = useSubscriptions();
  const savedId = params?.get('saved') ?? null;
  const [shownId, setShownId] = useState<string | null>(null);
  useEffect(() => {
    if (!savedId) return;
    setShownId(savedId);
    // Take it out of the address, so a reload or a shared link doesn't show it again
    const url = new URL(window.location.href);
    url.searchParams.delete('saved');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }, [savedId]);
  const saved = shownId ? subscriptions.find((s) => s.id === shownId) : undefined;
  return saved ? <SavedReminderNotice subscription={saved} message={`Saved "${saved.name}".`} /> : null;
}

export default function SubscriptionsPage() {
  const { subscriptions, stats, profile, isLoading, toggleStatus, deleteSubscription } =
    useSubscriptions();

  return (
    <AppErrorBoundary fallback={<SubscriptionScreenErrorFallback title="Unable to render subscriptions ledger" />}>
      <div className="space-y-6 max-w-3xl mx-auto">
        <Suspense fallback={null}>
          <JustSavedNotice />
        </Suspense>

        {/* Header (phones use the Add button in the top bar) */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="font-serif text-3xl sm:text-4xl tracking-tight text-foreground">
              Subscriptions
            </h1>
            <p className="font-mono text-xs text-muted-foreground mt-1.5">
              {subscriptions.length} tracked · <span className="font-semibold text-foreground">
                {formatMoney(stats.monthlyTotal, profile?.currency_preference || 'USD')}
              </span>{' '}
              monthly equivalent
            </p>
          </div>

          <div className="hidden sm:flex items-center gap-2">
            <ButtonLink href="/subscriptions/import" variant="outline" size="sm" className="gap-1.5">
              <UploadCloud className="w-3.5 h-3.5" aria-hidden="true" />
              Import statement
            </ButtonLink>

            <ButtonLink href="/subscriptions/new" variant="primary" size="sm" className="gap-1.5">
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add subscription
            </ButtonLink>
          </div>
        </div>

        {/* Subscription List with full interactive filters */}
        <SubscriptionList
          subscriptions={subscriptions}
          isLoading={isLoading}
          onToggleStatus={toggleStatus}
          onDelete={deleteSubscription}
        />
      </div>
    </AppErrorBoundary>
  );
}
