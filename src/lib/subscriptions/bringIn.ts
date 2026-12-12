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

  const [guestCategories, accountCategories, guestMethods, accountMethods] = await Promise.all([
    guest.categories(),
    account.categories(),
    guest.paymentMethods(),
    account.paymentMethods(),
  ]);
  const categoryIds = await linkByKey(
    guestCategories,
    accountCategories,
    toCopy.map((s) => s.category_id),
    (c: Category) => categorySlug(c.name, c.slug),
    (c) => account.addCategory({ name: c.name, slug: categorySlug(c.name, c.slug), color: c.color, icon: c.icon })
  );
  const paymentMethodIds = await linkByKey(
    guestMethods,
    accountMethods,
    toCopy.map((s) => s.payment_method_id),
    (m: PaymentMethod) => `${m.name.trim().toLowerCase()}|${m.type}`,
    (m) => account.addPaymentMethod({ name: m.name, type: m.type, last4: m.last4, color: m.color })
  );

  const added: Subscription[] = [];
  const failed: Subscription[] = [];
  for (const sub of toCopy) {
    const categoryId = sub.category_id ? categoryIds.get(sub.category_id) : null;
    const paymentMethodId = sub.payment_method_id ? paymentMethodIds.get(sub.payment_method_id) : null;
    // A category or payment method that couldn't be made counts as a failed copy, so
    // nothing of the Guest's is removed and the next Bring in tries again
    if (categoryId === undefined || paymentMethodId === undefined) {
      failed.push(sub);
      continue;
    }
    try {
      added.push(await account.addSubscription({ ...formOf(sub), category_id: categoryId, payment_method_id: paymentMethodId }));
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

/**
 * Guest id → account id for the categories or payment methods these subscriptions use,
 * matched by key and created in the account when missing. One that can't be made is left
 * out of the map, so its subscriptions count as failed. An id the Guest no longer has maps to null.
 */
async function linkByKey<T extends { id: string }>(
  mine: T[],
  theirs: T[],
  usedIds: (string | null | undefined)[],
  keyOf: (item: T) => string,
  create: (item: T) => Promise<T>
): Promise<Map<string, string | null>> {
  const ids = new Map<string, string | null>();
  const byKey = new Map(theirs.map((t) => [keyOf(t), t] as const));
  for (const id of new Set(usedIds.filter(Boolean) as string[])) {
    const item = mine.find((m) => m.id === id);
    if (!item) {
      ids.set(id, null);
      continue;
    }
    let match = byKey.get(keyOf(item));
    if (!match) {
      try {
        match = await create(item);
        byKey.set(keyOf(item), match);
      } catch {
        continue;
      }
    }
    ids.set(id, match.id);
  }
  return ids;
}
