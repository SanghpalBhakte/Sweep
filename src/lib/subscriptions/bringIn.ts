// Bring in: copying a Guest's subscriptions into the account someone just signed in to.
// Offered once per account on this browser, never done silently (ADR 0001). Copies,
// then removes the Guest copy only after every copy has saved.
import type { Category, PaymentMethod, Subscription, SubscriptionFormData } from '@/lib/types';
import { isAlreadyTracked } from '@/lib/utils/recurringDetector';
import type { SubscriptionStore } from './store';
import { GUEST_KEYS } from './store/guest';
import { categorySlug } from './store/shared';
import type { DeviceStorage } from './store/storage';

export interface BringInPlan {
  toCopy: Subscription[];
  /** Already in the account by name (the same loose match as for a statement Candidate). */
  skipped: Subscription[];
}

export interface BringInResult {
  added: Subscription[];
  skipped: Subscription[];
  failed: Subscription[];
}

/** Which Guest subscriptions to copy, and which the account already has. */
export function planBringIn(guestSubs: Subscription[], accountSubs: Subscription[]): BringInPlan {
  const tracked = accountSubs.map((s) => s.name);
  const toCopy: Subscription[] = [];
  const skipped: Subscription[] = [];
  for (const sub of guestSubs) {
    // Also skip a second Guest copy of something already being brought in
    if (isAlreadyTracked(sub.name, tracked)) skipped.push(sub);
    else {
      toCopy.push(sub);
      tracked.push(sub.name);
    }
  }
  return { toCopy, skipped };
}

/** The asked-once flag is per account, so another account on this browser is still asked. */
export const bringInAskedKey = (userId: string) => `sweep_bring_in_asked_${userId}`;

export function wasAskedToBringIn(storage: DeviceStorage, userId: string): boolean {
  return storage.get(bringInAskedKey(userId)) === '1';
}

export function markAskedToBringIn(storage: DeviceStorage, userId: string): void {
  storage.set(bringInAskedKey(userId), '1');
}

/**
 * Removes the Guest's subscriptions, categories and payment methods. The Guest profile and
 * this browser's settings (statement formats, dismissed tips) stay: they aren't the copy.
 */
export function removeGuestCopy(storage: DeviceStorage): void {
  for (const key of [...GUEST_KEYS.subscriptions, ...GUEST_KEYS.categories, ...GUEST_KEYS.paymentMethods]) {
    storage.remove(key);
  }
}

/** Copies the Guest's subscriptions into the account. Nothing is removed unless every copy saved. */
export async function bringIn(guest: SubscriptionStore, account: SubscriptionStore, guestStorage: DeviceStorage): Promise<BringInResult> {
  const [guestSubs, accountSubs] = await Promise.all([guest.subscriptions(), account.subscriptions()]);
  const { toCopy, skipped } = planBringIn(guestSubs, accountSubs);

  const categoryIds = await linkCategories(guest, account, toCopy);
  const paymentMethodIds = await linkPaymentMethods(guest, account, toCopy);

  const added: Subscription[] = [];
  const failed: Subscription[] = [];
  for (const sub of toCopy) {
    try {
      added.push(
        await account.addSubscription({
          ...formOf(sub),
          category_id: sub.category_id ? categoryIds.get(sub.category_id) ?? null : null,
          payment_method_id: sub.payment_method_id ? paymentMethodIds.get(sub.payment_method_id) ?? null : null,
        })
      );
    } catch {
      failed.push(sub);
    }
  }

  if (failed.length === 0) removeGuestCopy(guestStorage);
  return { added, skipped, failed };
}

/** A subscription as the form would save it: no ids, owner, timestamps or joined rows. */
function formOf(sub: Subscription): SubscriptionFormData {
  const { id: _id, user_id: _u, created_at: _c, updated_at: _up, monthly_amount: _m, category: _cat, payment_method: _pm, ...form } =
    sub;
  return form;
}

/** Guest category id → account category id, matched by slug; a missing one is created. */
async function linkCategories(guest: SubscriptionStore, account: SubscriptionStore, subs: Subscription[]) {
  const used = new Set(subs.map((s) => s.category_id).filter(Boolean) as string[]);
  const ids = new Map<string, string>();
  if (used.size === 0) return ids;
  const [mine, theirs] = await Promise.all([guest.categories(), account.categories()]);
  const bySlug = new Map(theirs.map((c) => [categorySlug(c.name, c.slug), c] as const));
  for (const cat of mine.filter((c: Category) => used.has(c.id))) {
    const slug = categorySlug(cat.name, cat.slug);
    let match = bySlug.get(slug);
    if (!match) {
      try {
        match = await account.addCategory({ name: cat.name, slug, color: cat.color, icon: cat.icon });
        bySlug.set(slug, match);
      } catch {
        continue; // saved uncategorised rather than not at all
      }
    }
    ids.set(cat.id, match.id);
  }
  return ids;
}

/** Guest payment method id → account one, matched by name and type; a missing one is created. */
async function linkPaymentMethods(guest: SubscriptionStore, account: SubscriptionStore, subs: Subscription[]) {
  const used = new Set(subs.map((s) => s.payment_method_id).filter(Boolean) as string[]);
  const ids = new Map<string, string>();
  if (used.size === 0) return ids;
  const keyOf = (m: PaymentMethod) => `${m.name.trim().toLowerCase()}|${m.type}`;
  const [mine, theirs] = await Promise.all([guest.paymentMethods(), account.paymentMethods()]);
  const byKey = new Map(theirs.map((m) => [keyOf(m), m] as const));
  for (const method of mine.filter((m) => used.has(m.id))) {
    let match = byKey.get(keyOf(method));
    if (!match) {
      try {
        match = await account.addPaymentMethod({ name: method.name, type: method.type, last4: method.last4, color: method.color });
        byKey.set(keyOf(match), match);
      } catch {
        continue;
      }
    }
    ids.set(method.id, match.id);
  }
  return ids;
}
