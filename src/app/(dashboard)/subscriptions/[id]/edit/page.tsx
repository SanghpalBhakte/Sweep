'use client';

import React from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useSubscriptions } from '@/context/SubscriptionContext';
import { SubscriptionDetailView } from '@/components/subscriptions/SubscriptionDetailView';
import { Subscription, SubscriptionFormData } from '@/lib/types';
import { Skeleton } from '@/components/ui/Skeleton';
import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { AppErrorBoundary } from '@/lib/errors/AppErrorBoundary';
import { SubscriptionScreenErrorFallback } from '@/lib/errors/SubscriptionScreenErrorFallback';

export default function EditSubscriptionPage() {
  const params = useParams();
  const router = useRouter();
  // ?review=1 (Review trial on Overview) opens the read-only detail with its cancel link, not the form
  const reviewing = useSearchParams()?.get('review') === '1';
  const id = typeof params?.id === 'string' ? params.id : Array.isArray(params?.id) ? params.id[0] : '';
  const { subscriptions, categories, paymentMethods, updateSubscription, deleteSubscription, isLoading: isContextLoading } =
    useSubscriptions();

  // The loaded list holds every subscription this person has
  const subscription = subscriptions.find((s) => s.id === id);

  const isLoading = isContextLoading && !subscription;

  if (isLoading) {
    return (
      <div className="space-y-4 max-w-xl mx-auto py-4">
        <div className="h-6 w-32 bg-surface-muted rounded-md animate-pulse" />
        <div className="sweep-card p-6 space-y-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-3/4" />
        </div>
      </div>
    );
  }

  if (!subscription) {
    return (
      <div className="py-16 text-center space-y-3 max-w-md mx-auto">
        <h2 className="text-base font-semibold text-foreground">
          Subscription not found
        </h2>
        <p className="text-xs text-muted-foreground max-w-xs mx-auto">
          The requested item may have been removed or does not exist in your active ledger.
        </p>
        <div className="pt-2">
          <Link
            href="/subscriptions"
            className="tap gap-1.5 px-3 py-1.5 rounded-lg border border-border text-xs font-medium text-foreground hover:bg-surface transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to subscriptions
          </Link>
        </div>
      </div>
    );
  }

  const handleUpdate = async (data: SubscriptionFormData) => {
    await updateSubscription(id, data);
  };

  const handleDelete = async (subId: string) => {
    await deleteSubscription(subId);
  };

  return (
    <AppErrorBoundary fallback={<SubscriptionScreenErrorFallback title="Unable to render subscription detail" />}>
      <SubscriptionDetailView
        subscription={subscription}
        categories={categories}
        paymentMethods={paymentMethods}
        onUpdate={handleUpdate}
        onDelete={handleDelete}
        initialEditMode={!reviewing}
      />
    </AppErrorBoundary>
  );
}
