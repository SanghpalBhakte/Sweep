'use client';

import React, { useEffect, useState } from 'react';
import { useSubscriptions } from '@/context/SubscriptionContext';
import { SubscriptionList } from '@/components/subscriptions/SubscriptionList';
import { ButtonLink } from '@/components/ui/Button';
import { Plus, UploadCloud } from 'lucide-react';
import { formatCurrency, formatMoney } from '@/lib/utils/currency';
import { AppErrorBoundary } from '@/lib/errors/AppErrorBoundary';
import { SubscriptionScreenErrorFallback } from '@/lib/errors/SubscriptionScreenErrorFallback';
import { SavedReminderNotice } from '@/components/reminders/SavedReminderNotice';

/** After Save on the add form (?saved=<id>): once, say whether Sweep will remind about it. */
function useJustSavedId(): string | null {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const url = new URL(window.location.href);
    const saved = url.searchParams.get('saved');
    if (!saved) return;
    setId(saved);
    // Take it out of the address, so a reload or a shared link doesn't show it again
    url.searchParams.delete('saved');
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }, []);
  return id;
}

export default function SubscriptionsPage() {
  const { subscriptions, stats, profile, isLoading, toggleStatus, deleteSubscription } =
    useSubscriptions();
  const justSavedId = useJustSavedId();
  const justSaved = justSavedId ? subscriptions.find((s) => s.id === justSavedId) : undefined;

  return (
    <AppErrorBoundary fallback={<SubscriptionScreenErrorFallback title="Unable to render subscriptions ledger" />}>
      <div className="space-y-6 max-w-3xl mx-auto">
        {justSaved ? <SavedReminderNotice subscription={justSaved} message={`Saved "${justSaved.name}".`} /> : null}

        {/* Header (phones use the Add button in the top bar) */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="font-serif text-3xl sm:text-4xl tracking-tight text-foreground">
              Subscriptions
            </h1>
            <p className="font-mono text-xs text-muted-foreground mt-1.5">
              {subscriptions.length} tracked · you pay{' '}
              <span className="font-semibold text-foreground">
                {formatMoney(stats.monthlyTotal, profile?.currency_preference || 'USD')} a month
              </span>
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
