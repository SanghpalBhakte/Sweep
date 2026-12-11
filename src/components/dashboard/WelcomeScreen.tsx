'use client';

import React, { useState } from 'react';
import { Button, ButtonLink } from '../ui/Button';
import { SweepLogo } from '../brand/SweepLogo';
import { useSubscriptions } from '@/context/SubscriptionContext';
import { useAuth } from '@/context/AuthContext';
import Link from 'next/link';
import { ArrowRight, Sparkles, UploadCloud } from 'lucide-react';

interface WelcomeScreenProps {
  onRestoreClick?: () => void;
}

export function WelcomeScreen({ onRestoreClick }: WelcomeScreenProps) {
  const { populateStarterTemplates } = useSubscriptions();
  const { user, isConfigured } = useAuth();
  const [isLoadingSample, setIsLoadingSample] = useState(false);

  const handleTrySample = async () => {
    setIsLoadingSample(true);
    try {
      await populateStarterTemplates();
    } finally {
      setIsLoadingSample(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-14rem)] flex flex-col items-center justify-center text-center px-4 py-8 sm:py-12 max-w-sm mx-auto animate-in fade-in duration-300">
      {/* Sweep Wordmark & Icon */}
      <div className="flex flex-col items-center mb-2">
        <SweepLogo variant="icon" size="lg" className="mb-4 shadow-sm" />
        <h1 className="font-serif text-3xl sm:text-4xl tracking-tight text-foreground">
          Sweep
        </h1>
      </div>

      {/* Supporting Line */}
      <p className="text-xs sm:text-sm text-muted-foreground mt-1 mb-8 font-normal leading-relaxed">
        {user
          ? 'Keep track of everything you pay for each month, and get a reminder before it renews.'
          : 'Track recurring payments and see what renews next. Sign in to set up reminders.'}
      </p>

      {/* Start here: add your own, or look around with samples first */}
      <div className="w-full space-y-2.5">
        <ButtonLink
          href="/subscriptions/new"
          variant="primary"
          size="lg"
          className="w-full justify-center text-sm font-medium shadow-xs py-2.5 gap-2"
        >
          Add your first subscription
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </ButtonLink>

        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={handleTrySample}
          isLoading={isLoadingSample}
          className="w-full justify-center text-sm font-medium py-2.5 gap-2"
        >
          {!isLoadingSample ? <Sparkles className="w-4 h-4 text-primary" aria-hidden="true" /> : null}
          Explore sample subscriptions
        </Button>

        <ButtonLink
          href="/subscriptions/import"
          variant="ghost"
          size="sm"
          className="w-full justify-center text-xs gap-1.5 py-2"
        >
          <UploadCloud className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
          Import a bank statement
        </ButtonLink>
      </div>

      {/* Returning users: their backup or their account, kept out of the way of new ones */}
      <div className="mt-6 pt-4 w-full border-t border-border/60 text-center text-sm text-muted-foreground space-y-0.5">
        <p className="text-xs">Returning?</p>
        <p className="flex flex-wrap items-center justify-center gap-x-3">
          {onRestoreClick ? (
            <button
              type="button"
              onClick={onRestoreClick}
              className="inline-flex items-center min-h-[44px] underline underline-offset-4 hover:text-foreground cursor-pointer"
            >
              Restore a backup
            </button>
          ) : (
            <Link
              href="/settings#restore"
              className="inline-flex items-center min-h-[44px] underline underline-offset-4 hover:text-foreground"
            >
              Restore a backup
            </Link>
          )}
          {/* On phones the sidebar (and its Sign In link) is hidden, so give returning users a way in */}
          {isConfigured && !user ? (
            <Link
              href="/login"
              className="inline-flex items-center min-h-[44px] font-semibold text-foreground underline underline-offset-4"
            >
              Sign in
            </Link>
          ) : null}
        </p>
      </div>
    </div>
  );
}
