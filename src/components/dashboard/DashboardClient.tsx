'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { addDays, format, parseISO } from 'date-fns';
import { useSubscriptions } from '@/context/SubscriptionContext';
import { useAuth } from '@/context/AuthContext';
import { InstallCard } from '@/components/pwa/InstallCard';
import { TurnOnRemindersCard, useShowTurnOnReminders } from '@/components/reminders/TurnOnRemindersCard';
import { WelcomeScreen } from '@/components/dashboard/WelcomeScreen';
import { Button, ButtonLink } from '@/components/ui/Button';
import { trialOutcomeChanges, type TrialOutcome } from '@/lib/subscriptions/trialOutcome';
import { RenewalStrip } from '@/components/dashboard/RenewalStrip';
import { AnimatedCurrency } from '@/components/ui/AnimatedCurrency';
import { Subscription } from '@/lib/types';
import {
  formatCurrency,
  formatCycle,
  formatMoney,
} from '@/lib/utils/currency';
import { formatShortDate, getCountdownBadge, getDaysUntil, trialEndDate, trialEnded } from '@/lib/utils/dates';
import { chargeAmount, chargesBetween, monthlyCost, type CostSub, type CostView } from '@/lib/subscriptions/cost';
import { Plus, UploadCloud, ChevronRight, CheckCircle2, WalletCards } from 'lucide-react';
import { cn } from '@/lib/utils/cn';

/**
 * What these subscriptions charge (your part) from `fromDays` to `toDays` days from today,
 * counting a weekly plan every week it repeats.
 */
function chargedWithin(subs: CostSub[], fromDays: number, toDays: number, view: CostView): number {
  const today = new Date();
  return subs.reduce(
    (sum, s) =>
      sum + chargesBetween(s, addDays(today, fromDays), addDays(today, toDays), view).reduce((a, c) => a + c.amount, 0),
    0
  );
}

const RestoreModal = dynamic(
  () => import('@/components/backup/RestoreModal').then((m) => m.RestoreModal),
  { ssr: false }
);

type GroupKey = 'overdue' | 'week' | 'month' | 'later';

const CYCLE_WORD: Record<string, string> = {
  monthly: 'monthly',
  quarterly: 'every 3 months',
  yearly: 'yearly',
};

// One ruled line at the bottom of the statement: label, dotted leader, value.
function TallyLine({
  label,
  children,
  muted = false,
}: {
  label: string;
  children: React.ReactNode;
  muted?: boolean;
}) {
  return (
    <div className="flex items-baseline py-1.5">
      <span className="font-mono text-[13px]">{label}</span>
      <i aria-hidden="true" className="leader" />
      <span
        className={cn(
          'font-mono text-sm tabular-nums',
          muted ? 'text-muted-foreground' : 'font-semibold'
        )}
      >
        {children}
      </span>
    </div>
  );
}

// A card in the dashboard side column.
function SidePanel({
  title,
  href,
  linkLabel,
  children,
}: {
  title: string;
  href?: string;
  linkLabel?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="sweep-card p-5" aria-label={title}>
      <div className="flex items-baseline justify-between mb-4">
        <h2 className="font-serif text-lg leading-tight">{title}</h2>
        {href ? (
          <Link
            href={href}
            className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground transition-colors"
          >
            {linkLabel}
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function PanelSkeleton({ rows }: { rows: number }) {
  return (
    <div className="space-y-3" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-4 w-full sweep-skeleton" />
      ))}
    </div>
  );
}

function PanelEmpty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}

// One subscription on the statement.
function StatementLine({ sub, group }: { sub: Subscription; group: GroupKey }) {
  const countdown = getCountdownBadge(sub.next_renewal_date);
  const cycle = sub.billing_cycle !== 'monthly' ? formatCycle(sub.billing_cycle, sub.custom_interval_days) : '';
  const dateText = formatShortDate(sub.next_renewal_date);

  const notes: string[] = [];
  if (group === 'overdue') notes.push(`Was due ${dateText}`);
  else if (group === 'week') notes.push(`${dateText} · ${countdown.label}`);
  else notes.push(dateText);
  // A trial counts down to its own end date, the same one the Review trial row shows
  const trialEnds = trialEndDate(sub);
  const trialDays = getDaysUntil(trialEnds);
  const trialUrgent = sub.is_trial && trialDays >= 0 && trialDays <= 7;
  const trialCountdown = getCountdownBadge(trialEnds);
  if (sub.is_trial && !trialUrgent) notes.push('Free trial');
  notes.push(
    sub.billing_cycle === 'custom'
      ? `every ${sub.custom_interval_days || 30} days`
      : CYCLE_WORD[sub.billing_cycle] || 'recurring'
  );

  return (
    <Link
      href={`/subscriptions/${sub.id}/edit`}
      className={cn(
        'relative block min-h-[56px] py-2.5 hover:bg-foreground/[0.04] transition-colors',
        group === 'overdue' && 'pb-5'
      )}
    >
      <span className="flex items-baseline">
        <span className="font-serif text-[17px] leading-tight">{sub.name}</span>
        <i aria-hidden="true" className="leader" />
        <span className="relative font-mono text-[15px] font-semibold tabular-nums whitespace-nowrap">
          {formatCurrency(sub.amount, sub.currency)}
          {cycle ? (
            <span className="ml-1 text-xs font-normal text-muted-foreground">{cycle}</span>
          ) : null}
          {group === 'week' ? (
            <svg
              className="biro-circle"
              viewBox="0 0 100 40"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path d="M14 8 C34 -1 86 0 95 14 C102 27 64 39 30 35 C6 32 -2 17 12 9 C20 5 31 3 42 3" />
            </svg>
          ) : null}
        </span>
      </span>
      <span className={cn('mt-0.5 block font-mono text-xs text-muted-foreground', group === 'overdue' ? 'pr-24' : 'pr-1')}>
        {notes.join(' · ')}
        {trialUrgent ? (
          <span className="block font-semibold text-danger">Trial ends {trialCountdown.label.toLowerCase()}</span>
        ) : null}
      </span>
      {group === 'overdue' ? (
        <span aria-hidden="true" className="stamp text-danger absolute right-1 bottom-1">
          Overdue
        </span>
      ) : null}
    </Link>
  );
}

// A free trial ending soon: when it ends, what it then costs, and where to review it.
function TrialReviewRow({ sub, displayCurrency, view }: { sub: Subscription; displayCurrency: string; view: CostView }) {
  const ends = trialEndDate(sub);
  const days = getDaysUntil(ends);
  const billCurrency = sub.currency || displayCurrency;
  const converted = billCurrency.toUpperCase() !== displayCurrency.toUpperCase();
  const cycle = formatCycle(sub.billing_cycle, sub.custom_interval_days);
  return (
    <li className="py-2">
      <div className="flex items-start gap-2.5 text-sm">
        <span aria-hidden="true" className="mt-1.5 w-2 h-2 rounded-full shrink-0 bg-danger" />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-foreground truncate">{sub.name}</p>
          <p className="text-xs text-muted-foreground">
            Trial ends {format(parseISO(ends), 'EEE d MMM')}
            {days === 0 ? ' (today)' : days === 1 ? ' (tomorrow)' : ` (in ${days} days)`}
          </p>
          <p className="text-xs text-muted-foreground font-mono">
            {sub.amount > 0 ? (
              <>
                then {formatCurrency(sub.amount, billCurrency)}
                {cycle}
                {converted ? ` (≈ ${formatMoney(chargeAmount(sub, view), displayCurrency)})` : ''}
              </>
            ) : (
              'First charge unknown'
            )}
          </p>
        </div>
        <Link
          href={`/subscriptions/${sub.id}/edit?review=1`}
          className="shrink-0 inline-flex items-center min-h-[44px] text-xs font-semibold text-foreground underline underline-offset-4"
        >
          Review trial
        </Link>
      </div>
    </li>
  );
}

/** A Free trial past its Trial end: asks once what happened. Totals count it as kept meanwhile. */
function TrialOutcomeRow({ sub, onAnswer }: { sub: Subscription; onAnswer: (sub: Subscription, outcome: TrialOutcome) => Promise<void> }) {
  const [saving, setSaving] = useState<TrialOutcome | null>(null);
  const [failed, setFailed] = useState(false);
  const answer = async (outcome: TrialOutcome) => {
    setSaving(outcome);
    setFailed(false);
    try {
      await onAnswer(sub, outcome);
    } catch {
      setFailed(true);
      setSaving(null);
    }
  };
  return (
    <li className="py-2" data-testid="trial-outcome">
      <div className="flex items-start gap-2.5 text-sm">
        <span aria-hidden="true" className="mt-1.5 w-2 h-2 rounded-full shrink-0 bg-warning" />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-foreground truncate">{sub.name}</p>
          <p className="text-xs text-muted-foreground">
            Trial ended {format(parseISO(trialEndDate(sub)), 'EEE d MMM')}. Kept or cancelled?
          </p>
          <p className="text-xs text-muted-foreground">Counted as kept until you say.</p>
          {failed ? <p className="text-xs text-danger">That didn&apos;t save. Try again.</p> : null}
          <div className="mt-1.5 flex gap-2">
            <Button size="xs" variant="outline" disabled={saving !== null} onClick={() => answer('kept')}>
              {saving === 'kept' ? 'Saving…' : 'Kept'}
            </Button>
            <Button size="xs" variant="ghost" disabled={saving !== null} onClick={() => answer('cancelled')}>
              {saving === 'cancelled' ? 'Saving…' : 'Cancelled'}
            </Button>
          </div>
        </div>
      </div>
    </li>
  );
}

export function DashboardClient() {
  const { subscriptions, stats, displayCurrency, exchangeRates, isLoading, updateSubscription } = useSubscriptions();
  const { user } = useAuth();
  const showTurnOnReminders = useShowTurnOnReminders(subscriptions.length > 0, Boolean(user));

  const [isRestoreModalOpen, setIsRestoreModalOpen] = useState(false);
  // Today in the person's own timezone. Set after load: the server's date can differ,
  // which made the page's text disagree with what the browser rendered (React error 418).
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => setNow(new Date()), []);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [period, setPeriod] = useState<'monthly' | 'yearly'>('monthly');

  const targetCurrency = stats.displayCurrency || displayCurrency || 'USD';

  const activeSubscriptions = useMemo(
    () => subscriptions.filter((s) => s.status === 'active'),
    [subscriptions]
  );

  const view: CostView = useMemo(
    () => ({ currency: targetCurrency, rates: exchangeRates.rates }),
    [targetCurrency, exchangeRates.rates]
  );

  // Next 7 days total (charges due today through a week from now)
  const next7 = useMemo(() => {
    const due = activeSubscriptions.filter((s) => {
      const days = getDaysUntil(s.next_renewal_date);
      return days >= 0 && days <= 7;
    });
    return { count: due.length, total: chargedWithin(due, 0, 7, view) };
  }, [activeSubscriptions, view]);

  // Statement sections, in date order: overdue, this week, later this month, later
  const groups = useMemo(() => {
    const sorted = [...activeSubscriptions].sort(
      (a, b) => new Date(a.next_renewal_date).getTime() - new Date(b.next_renewal_date).getTime()
    );
    const buckets: Record<GroupKey, Subscription[]> = { overdue: [], week: [], month: [], later: [] };
    for (const sub of sorted) {
      // A trial past its Trial end waits for its Trial outcome in Needs a look; it is not overdue
      if (trialEnded(sub)) continue;
      const days = getDaysUntil(sub.next_renewal_date);
      if (days < 0) buckets.overdue.push(sub);
      else if (days <= 7) buckets.week.push(sub);
      else if (days <= 30) buckets.month.push(sub);
      else buckets.later.push(sub);
    }
    const titles: Record<GroupKey, string> = {
      overdue: 'Overdue',
      week: 'Coming up (next 7 days)',
      month: 'Later this month',
      later: 'Later',
    };
    return (['overdue', 'week', 'month', 'later'] as GroupKey[])
      // Coming up always shows, even when empty, so reminders are visible without push
      .filter((key) => buckets[key].length > 0 || (key === 'week' && sorted.length > 0))
      .map((key) => ({
        key,
        title: titles[key],
        items: buckets[key],
        total:
          key === 'week'
            ? chargedWithin(buckets.week, 0, 7, view)
            : key === 'month'
              ? chargedWithin(buckets.month, 8, 30, view)
              : buckets[key].reduce((sum, s) => sum + chargeAmount(s, view), 0),
      }));
  }, [activeSubscriptions, view]);

  const overdueGroup = groups.find((g) => g.key === 'overdue');
  const weekGroup = groups.find((g) => g.key === 'week');
  // Free trials ending in the next 7 days, soonest first, each with its own Review trial row
  const trialsEndingSubs = activeSubscriptions
    .filter((s) => {
      const d = getDaysUntil(trialEndDate(s));
      return s.is_trial && d >= 0 && d <= 7;
    })
    .sort((a, b) => getDaysUntil(trialEndDate(a)) - getDaysUntil(trialEndDate(b)));
  const trialsEnding = trialsEndingSubs.length;
  const trialsEndedSubs = activeSubscriptions.filter((s) => trialEnded(s));
  const answerTrial = async (sub: Subscription, outcome: TrialOutcome) => {
    await updateSubscription(sub.id, trialOutcomeChanges(sub, outcome));
  };

  // Each active subscription's cost per month, in the display currency
  const monthlyCosts = useMemo(
    () =>
      activeSubscriptions.map((sub) => ({
        sub,
        monthly: monthlyCost(sub, view),
      })),
    [activeSubscriptions, view]
  );

  const share = (monthly: number) =>
    stats.monthlyTotal > 0 ? Math.min(100, Math.round((monthly / stats.monthlyTotal) * 100)) : 0;

  // Side panels: spend by category, biggest costs, what pays for it, what needs a look
  const categorySpend = useMemo(() => {
    const map: Record<string, { name: string; color: string; monthly: number }> = {};
    for (const { sub, monthly } of monthlyCosts) {
      const id = sub.category_id || 'unassigned';
      map[id] ??= { name: sub.category?.name || 'Unassigned', color: '', monthly: 0 };
      map[id].monthly += monthly;
    }
    const sorted = Object.entries(map)
      .map(([id, d]) => ({ id, ...d }))
      .sort((a, b) => b.monthly - a.monthly);
    const top =
      sorted.length <= 5
        ? sorted
        : [
            ...sorted.slice(0, 4),
            { id: 'other', name: 'Everything else', color: '', monthly: sorted.slice(4).reduce((sum, c) => sum + c.monthly, 0) },
          ];
    // Stored category colours are names ('moss', 'ochre') with no CSS behind them,
    // so colour by rank from the theme's chart palette instead.
    return top.map((c, i) => ({
      ...c,
      color: c.id === 'other' ? 'hsl(var(--muted-foreground))' : `hsl(var(--chart-${i + 1}))`,
    }));
  }, [monthlyCosts]);

  const biggestCosts = useMemo(
    () => [...monthlyCosts].sort((a, b) => b.monthly - a.monthly).slice(0, 4),
    [monthlyCosts]
  );

  const paymentSpend = useMemo(() => {
    const map: Record<string, { name: string; monthly: number; count: number }> = {};
    for (const { sub, monthly } of monthlyCosts) {
      if (!sub.payment_method) continue;
      const pm = sub.payment_method;
      map[pm.id] ??= { name: pm.last4 ? `${pm.name} ·· ${pm.last4}` : pm.name, monthly: 0, count: 0 };
      map[pm.id].monthly += monthly;
      map[pm.id].count += 1;
    }
    return Object.entries(map)
      .map(([id, d]) => ({ id, ...d }))
      .sort((a, b) => b.monthly - a.monthly)
      .slice(0, 4);
  }, [monthlyCosts]);

  const priceHikes = activeSubscriptions.filter(
    (s) => s.previous_amount != null && s.amount > s.previous_amount && !s.price_hike_reviewed_at
  ).length;

  const attention = [
    overdueGroup
      ? { key: 'overdue', tone: 'danger', text: `${overdueGroup.items.length} overdue payment${overdueGroup.items.length === 1 ? '' : 's'}`, href: '/subscriptions' }
      : null,
    priceHikes > 0
      ? { key: 'hikes', tone: 'warning', text: `${priceHikes} price increase${priceHikes === 1 ? '' : 's'} to review`, href: '/insights' }
      : null,
    stats.cancelCandidateCount > 0
      ? { key: 'cancel', tone: 'muted', text: `${stats.cancelCandidateCount} planning to cancel`, href: '/subscriptions?tab=kill' }
      : null,
  ].filter(Boolean) as { key: string; tone: 'danger' | 'warning' | 'muted'; text: string; href: string }[];

  // Bill currencies shown converted to the display currency, so totals say they are approximate
  const convertedFrom = useMemo(
    () => [
      ...new Set(
        activeSubscriptions
          .map((s) => (s.currency || targetCurrency).toUpperCase())
          .filter((c) => c !== targetCurrency.toUpperCase())
      ),
    ],
    [activeSubscriptions, targetCurrency]
  );

  const isConverted = (sub: Subscription) =>
    Boolean(sub.currency) && sub.currency!.toUpperCase() !== targetCurrency.toUpperCase();

  const heroValue = period === 'monthly' ? stats.monthlyTotal : stats.yearlyProjected;

  // Zero-subscription state
  if (!isLoading && subscriptions.length === 0) {
    return (
      <>
        <WelcomeScreen onRestoreClick={() => setIsRestoreModalOpen(true)} />
        <RestoreModal
          isOpen={isRestoreModalOpen}
          onClose={() => setIsRestoreModalOpen(false)}
          onSuccess={() => setIsRestoreModalOpen(false)}
        />
      </>
    );
  }

  // Shown in the side column on wider screens and under the statement on phones
  const needsALook = (
          <SidePanel title="Needs a look">
            {isLoading ? (
              <PanelSkeleton rows={2} />
            ) : attention.length > 0 || trialsEnding > 0 || trialsEndedSubs.length > 0 ? (
              <ul className="-my-1">
                {trialsEndedSubs.map((sub) => (
                  <TrialOutcomeRow key={sub.id} sub={sub} onAnswer={answerTrial} />
                ))}
                {trialsEndingSubs.map((sub) => (
                  <TrialReviewRow key={sub.id} sub={sub} displayCurrency={targetCurrency} view={view} />
                ))}
                {attention.map((item) => (
                  <li key={item.key}>
                    <Link
                      href={item.href}
                      className="group flex items-center gap-2.5 min-h-[40px] text-sm hover:text-foreground transition-colors"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          'w-2 h-2 rounded-full shrink-0',
                          item.tone === 'danger' ? 'bg-danger' : item.tone === 'warning' ? 'bg-warning' : 'bg-muted-foreground'
                        )}
                      />
                      <span className="flex-1">{item.text}</span>
                      <ChevronRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flex items-center gap-2.5 text-sm text-muted-foreground">
                <CheckCircle2 className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
                All clear. Nothing overdue or ending soon.
              </p>
            )}
          </SidePanel>
  );

  return (
    <div className="animate-in fade-in duration-150">
      {/* Page title + actions (phones use the Add button in the top bar) */}
      <div className="flex items-end justify-between gap-4 mb-6 max-sm:mb-0">
        <div className="max-sm:sr-only">
          <h1 className="font-serif text-2xl lg:text-[1.75rem] leading-tight tracking-tight">Overview</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {now ? format(now, 'EEEE, d MMMM') : '\u00a0'}
            {!isLoading ? ` · ${activeSubscriptions.length} active` : ''}
          </p>
        </div>
        <div className="hidden sm:flex items-center gap-2 shrink-0">
          <ButtonLink href="/subscriptions/import" variant="outline" size="sm" className="gap-1.5">
            <UploadCloud className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Import statement</span>
          </ButtonLink>
          <ButtonLink href="/subscriptions/new" variant="primary" size="sm" className="gap-1.5 px-3">
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add subscription</span>
          </ButtonLink>
        </div>
      </div>

      {/* One card at a time: turn reminders on first, then install (iPhone needs install first) */}
      {showTurnOnReminders ? (
        <TurnOnRemindersCard className="mb-4 max-sm:mt-2" />
      ) : user ? (
        <InstallCard hasSubscriptions={subscriptions.length > 0} className="mb-4 max-sm:mt-2" />
      ) : null}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 xl:gap-8 items-start">
        {/* ─── The statement ─────────────────────────────────────── */}
        <div className="paper-sheet lg:col-span-7">
          <section aria-label="Spending statement" className="paper px-5 sm:px-8 pt-10 pb-10">
            <header className="flex flex-col items-center gap-1 text-center">
              <h2 className="ink-label">Statement{now ? ` · ${format(now, 'MMM yyyy')}` : ''}</h2>
              <p className="font-mono text-xs text-muted-foreground">
                {now ? `Printed ${format(now, 'd MMM')} · ` : ''}{activeSubscriptions.length} subscription
                {activeSubscriptions.length === 1 ? '' : 's'}
              </p>
            </header>

            <div className="rule-dashed my-4" />

            <div className="text-center">
              <div
                role="group"
                aria-label="What it costs, whatever each plan's billing cycle"
                className="flex items-center justify-center gap-x-1"
              >
                {/* Phones: one short line. Wider screens spell out each option. */}
                <span className="ink-label mr-1 sm:hidden">Equivalent</span>
                {(['monthly', 'yearly'] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    aria-pressed={period === p}
                    onClick={() => setPeriod(p)}
                    className={cn(
                      'relative inline-flex items-center min-h-[44px] px-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] cursor-pointer transition-colors',
                      period === p ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {p === 'monthly' ? 'Monthly' : 'Yearly'}
                    <span className="max-sm:sr-only">&nbsp;equivalent</span>
                    {period === p ? (
                      <span
                        aria-hidden="true"
                        className="absolute left-2 right-2 bottom-2 h-[2px] bg-danger"
                      />
                    ) : null}
                  </button>
                ))}
              </div>

              <div className="text-foreground">
                {isLoading ? (
                  <div className="mx-auto my-2 h-[3.25rem] w-48 sweep-skeleton" aria-hidden="true" />
                ) : (
                  <AnimatedCurrency
                    value={heroValue}
                    currency={targetCurrency}
                    className="font-serif text-[3.25rem] sm:text-[4.25rem] leading-none tracking-tight"
                  />
                )}
              </div>

              {!isLoading ? (
                <p className="mt-2 font-mono text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">
                    {formatMoney(period === 'monthly' ? stats.yearlyProjected : stats.monthlyTotal, targetCurrency)}
                  </span>
                  {period === 'monthly' ? ' a year' : ' a month'}
                </p>
              ) : null}
              {!isLoading && convertedFrom.length > 0 ? (
                <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                  ≈ Includes amounts converted from {convertedFrom.join(', ')} at today&apos;s rate
                </p>
              ) : null}

              {!isLoading ? (
                <p className="mt-4 inline-flex flex-wrap items-baseline justify-center gap-x-2 rounded-lg border border-foreground/15 px-3 py-2 font-mono">
                  <span className="text-[13px]">Due in the next 30 days:</span>
                  <span className="text-lg font-semibold tabular-nums text-foreground">
                    {formatMoney(stats.upcoming30DaysTotal, targetCurrency)}
                  </span>
                </p>
              ) : null}
            </div>

            {!isLoading && groups.length > 0 ? (
              <p className="mt-4 flex flex-wrap justify-center gap-x-2 text-center font-mono text-[13px] leading-snug">
                {overdueGroup ? (
                  <span className="whitespace-nowrap font-semibold text-danger">
                    {overdueGroup.items.length} overdue ({formatMoney(overdueGroup.total, targetCurrency)})
                  </span>
                ) : null}
                <span className="whitespace-nowrap">
                  {weekGroup
                    ? `${weekGroup.items.length} due this week (${formatMoney(weekGroup.total, targetCurrency)})`
                    : 'Nothing due this week'}
                </span>
                {trialsEnding > 0 ? (
                  <span className="whitespace-nowrap font-semibold text-danger">
                    {trialsEnding} free trial{trialsEnding === 1 ? '' : 's'} ending soon
                  </span>
                ) : null}
              </p>
            ) : null}

            {!isLoading ? <RenewalStrip subscriptions={activeSubscriptions} view={view} /> : null}

            <div className="rule-double mt-5 mb-2" />

            {isLoading ? (
              <div className="space-y-4 pt-3" aria-hidden="true">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="space-y-1.5">
                    <div className="h-4 w-40 sweep-skeleton" />
                    <div className="h-3 w-28 sweep-skeleton" />
                  </div>
                ))}
              </div>
            ) : groups.length === 0 ? (
              <p className="py-6 text-center font-mono text-xs text-muted-foreground">
                No active subscriptions. Resume one or add a new one.
              </p>
            ) : (
              groups.map((group) => (
                <section key={group.key} aria-labelledby={`group-${group.key}`} className="mt-4">
                  <div className="flex items-baseline justify-between pt-2 pb-0.5">
                    <h2
                      id={`group-${group.key}`}
                      className={cn(
                        'font-mono text-[11px] font-bold uppercase tracking-[0.14em]',
                        group.key === 'overdue' ? 'text-danger' : 'text-foreground'
                      )}
                    >
                      {group.title}
                    </h2>
                    <span className="font-mono text-xs tabular-nums text-muted-foreground">
                      {formatMoney(group.total, targetCurrency)}
                    </span>
                  </div>
                  {(group.key !== 'overdue' && group.key !== 'week' && group.items.length > 4 && !expanded[group.key]
                    ? group.items.slice(0, 3)
                    : group.items
                  ).map((sub) => (
                    <StatementLine key={sub.id} sub={sub} group={group.key} />
                  ))}
                  {group.items.length === 0 ? (
                    <p className="py-2 font-mono text-xs text-muted-foreground">Nothing renews in the next 7 days.</p>
                  ) : null}
                  {group.key !== 'overdue' && group.key !== 'week' && group.items.length > 4 ? (
                    <button
                      type="button"
                      aria-expanded={!!expanded[group.key]}
                      onClick={() => setExpanded((e) => ({ ...e, [group.key]: !e[group.key] }))}
                      className="mt-1 flex min-h-[44px] w-full cursor-pointer items-center justify-center font-mono text-[13px] text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
                    >
                      {expanded[group.key] ? 'Show fewer' : `Show ${group.items.length - 3} more`}
                    </button>
                  ) : null}
                </section>
              ))
            )}

            {!isLoading ? (
              <>
                <div className="rule-single mt-6 mb-1" />
                <TallyLine label="Next 7 days" muted={next7.count === 0}>
                  {next7.count > 0 ? formatMoney(next7.total, targetCurrency) : 'Nothing due'}
                </TallyLine>
                {stats.cancelCandidateCount > 0 ? (
                  <Link
                    href="/subscriptions"
                    className="flex items-baseline py-3 hover:bg-foreground/[0.04] transition-colors"
                  >
                    <span className="font-mono text-[13px]">Planning to cancel</span>
                    <i aria-hidden="true" className="leader" />
                    <span className="font-mono text-sm font-semibold tabular-nums">
                      {stats.cancelCandidateCount}
                    </span>
                  </Link>
                ) : null}
                <div className="rule-double mt-2" />
              </>
            ) : null}

            <Link
              href="/subscriptions/new"
              className="mt-6 flex min-h-[48px] items-center justify-center gap-2 border-[1.5px] border-dashed border-foreground font-mono text-[13px] font-semibold tracking-[0.04em] hover:bg-foreground/[0.05] transition-colors"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add a subscription
            </Link>
            <Link
              href="/subscriptions/import"
              className="mt-1 flex min-h-[44px] items-center justify-center font-mono text-[13px] text-muted-foreground underline underline-offset-4 hover:text-foreground transition-colors"
            >
              Import from a bank statement
            </Link>
          </section>
        </div>

        <div className="md:hidden">{needsALook}</div>

        {/* ─── Side column: where the money goes ───────────────────── */}
        <aside className="hidden md:grid md:grid-cols-2 lg:grid-cols-1 gap-4 lg:col-span-5 lg:sticky lg:top-20 items-start">
          <SidePanel title="Spend by category" href="/insights" linkLabel="Insights">
            {isLoading ? (
              <PanelSkeleton rows={3} />
            ) : categorySpend.length > 0 ? (
              <>
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-surface gap-px" aria-hidden="true">
                  {categorySpend.map((cat) => (
                    <div key={cat.id} style={{ width: `${share(cat.monthly)}%`, backgroundColor: cat.color }} />
                  ))}
                </div>
                <ul className="mt-4 space-y-2.5">
                  {categorySpend.map((cat) => (
                    <li key={cat.id} className="flex items-center gap-2.5 text-sm">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: cat.color }} aria-hidden="true" />
                      <span className="truncate flex-1">{cat.name}</span>
                      <span className="font-mono text-xs tabular-nums text-muted-foreground w-9 text-right">{share(cat.monthly)}%</span>
                      <span className="font-mono text-xs tabular-nums font-semibold w-16 text-right">
                        {formatMoney(cat.monthly, targetCurrency)}
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <PanelEmpty>Add a subscription to see where your money goes.</PanelEmpty>
            )}
          </SidePanel>

          {needsALook}

          <SidePanel title="Biggest costs" href="/subscriptions" linkLabel="All">
            {isLoading ? (
              <PanelSkeleton rows={3} />
            ) : biggestCosts.length > 0 ? (
              <ol className="space-y-3">
                {biggestCosts.map(({ sub, monthly }, i) => (
                  <li key={sub.id}>
                    <Link href={`/subscriptions/${sub.id}/edit`} className="group block">
                      <span className="flex items-baseline gap-2.5 text-sm">
                        <span className="font-mono text-xs text-muted-foreground w-3">{i + 1}</span>
                        <span className="truncate flex-1 group-hover:underline underline-offset-4">{sub.name}</span>
                        <span className="font-mono text-xs tabular-nums font-semibold">
                          {isConverted(sub) ? '≈ ' : ''}
                          {formatMoney(monthly, targetCurrency)}
                          <span className="font-normal text-muted-foreground">/mo</span>
                        </span>
                      </span>
                      {isConverted(sub) || sub.billing_cycle !== 'monthly' ? (
                        <span className="ml-5.5 block font-mono text-[11px] text-muted-foreground">
                          {formatCurrency(sub.amount, sub.currency || targetCurrency)}
                          {formatCycle(sub.billing_cycle, sub.custom_interval_days)} bill
                        </span>
                      ) : null}
                      <span className="mt-1.5 ml-5.5 block h-1 rounded-full bg-surface overflow-hidden" aria-hidden="true">
                        <span className="block h-full rounded-full bg-foreground/70" style={{ width: `${share(monthly)}%` }} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            ) : (
              <PanelEmpty>No active subscriptions yet.</PanelEmpty>
            )}
          </SidePanel>

          {paymentSpend.length > 0 ? (
            <SidePanel title="Paid with" href="/settings" linkLabel="Manage">
              <ul className="space-y-2.5">
                {paymentSpend.map((pm) => (
                  <li key={pm.id} className="flex items-center gap-2.5 text-sm">
                    <WalletCards className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
                    <span className="truncate flex-1">{pm.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">{pm.count}</span>
                    <span className="font-mono text-xs tabular-nums font-semibold w-16 text-right">
                      {formatMoney(pm.monthly, targetCurrency)}
                    </span>
                  </li>
                ))}
              </ul>
            </SidePanel>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
