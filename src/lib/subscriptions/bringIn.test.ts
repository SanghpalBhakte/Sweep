// Bring in, through its interface: a real Guest store in memory and a stand-in account store.
// Dummy data only.
import { describe, expect, it } from 'vitest';
import type { Category, Subscription, SubscriptionFormData } from '@/lib/types';
import { bringIn, markAskedToBringIn, planBringIn, wasAskedToBringIn } from './bringIn';
import type { SubscriptionStore } from './store';
import { GUEST_KEYS, guestStore } from './store/guest';
import { memoryStorage } from './store/storage';

const form = (name: string, over: Partial<SubscriptionFormData> = {}): SubscriptionFormData => ({
  name,
  amount: 139,
  currency: 'INR',
  billing_cycle: 'monthly',
  next_renewal_date: '2027-01-05',
  status: 'active',
  ...over,
} as SubscriptionFormData);

/** An account store kept in memory; `failOn` names make addSubscription throw. */
function fakeAccount(existing: string[] = [], failOn: string[] = []) {
  const subs: Subscription[] = existing.map((name, i) => ({ ...form(name), id: `acc-${i}` }) as Subscription);
  const categories: Category[] = [{ id: 'acc-cat-media', user_id: 'u1', name: 'Media & Reading', slug: 'media-reading', color: '#000', icon: 'book', created_at: '' }];
  const store = {
    async subscriptions() {
      return subs;
    },
    async categories() {
      return categories;
    },
    async paymentMethods() {
      return [];
    },
    async addSubscription(f: SubscriptionFormData) {
      if (failOn.includes(f.name)) throw new Error('offline');
      const created = { ...f, id: `acc-${subs.length}` } as Subscription;
      subs.push(created);
      return created;
    },
    async addCategory(input: { name: string; slug?: string }) {
      const created = { id: `acc-cat-${input.slug}`, user_id: 'u1', name: input.name, slug: input.slug!, color: '#000', icon: 'folder', created_at: '' };
      categories.push(created);
      return created;
    },
  } as unknown as SubscriptionStore;
  return { store, subs, categories };
}

async function guestWith(...names: string[]) {
  const storage = memoryStorage();
  const guest = guestStore(storage);
  for (const name of names) await guest.addSubscription(form(name));
  return { storage, guest };
}

describe('planBringIn', () => {
  it('skips what the account already has by loose name, so nothing is counted twice', () => {
    const plan = planBringIn(
      [form('Spotify Premium'), form('Netflix')] as Subscription[],
      [form('Spotify')] as Subscription[]
    );
    expect(plan.skipped.map((s) => s.name)).toEqual(['Spotify Premium']);
    expect(plan.toCopy.map((s) => s.name)).toEqual(['Netflix']);
  });
});

describe('bringIn', () => {
  it('copies the rest and removes the Guest copy once every copy has saved', async () => {
    const { storage, guest } = await guestWith('Spotify Premium', 'Dummy Cloud');
    const account = fakeAccount(['Spotify']);
    const result = await bringIn(guest, account.store, storage);
    expect(result.added.map((s) => s.name)).toEqual(['Dummy Cloud']);
    expect(result.skipped.map((s) => s.name)).toEqual(['Spotify Premium']);
    expect(result.failed).toEqual([]);
    expect(account.subs.map((s) => s.name)).toEqual(['Spotify', 'Dummy Cloud']);
    expect(storage.get(GUEST_KEYS.subscriptions[0])).toBeNull();
  });

  it('removes nothing when one copy fails, so the Guest copy is never lost', async () => {
    const { storage, guest } = await guestWith('Dummy A', 'Dummy B');
    const result = await bringIn(guest, fakeAccount([], ['Dummy B']).store, storage);
    expect(result.failed.map((s) => s.name)).toEqual(['Dummy B']);
    expect((await guest.subscriptions()).map((s) => s.name).sort()).toEqual(['Dummy A', 'Dummy B']);
  });

  it('keeps the Guest profile and this browser\'s settings', async () => {
    const { storage, guest } = await guestWith('Dummy A');
    await guest.updateProfile({ currency_preference: 'INR' });
    storage.set('sweep_onboarding_dismissed_v1', '1');
    await bringIn(guest, fakeAccount().store, storage);
    expect((await guest.profile()).currency_preference).toBe('INR');
    expect(storage.get('sweep_onboarding_dismissed_v1')).toBe('1');
  });

  it('links categories by slug, creating one the account lacks', async () => {
    const { storage, guest } = await guestWith();
    const media = (await guest.categories()).find((c) => c.slug === 'media-reading');
    const own = await guest.addCategory({ name: 'Dummy Hobbies' });
    await guest.addSubscription(form('Dummy Reader', { category_id: media?.id }));
    await guest.addSubscription(form('Dummy Club', { category_id: own.id }));
    const account = fakeAccount();
    await bringIn(guest, account.store, storage);
    const byName = Object.fromEntries(account.subs.map((s) => [s.name, s.category_id]));
    expect(byName['Dummy Reader']).toBe('acc-cat-media');
    expect(byName['Dummy Club']).toBe('acc-cat-dummy-hobbies');
  });
});

describe('bringIn when a category cannot be made', () => {
  it('counts that subscription as failed and removes nothing', async () => {
    const { storage, guest } = await guestWith();
    const own = await guest.addCategory({ name: 'Dummy Hobbies' });
    await guest.addSubscription(form('Dummy Club', { category_id: own.id }));
    const account = fakeAccount();
    (account.store as unknown as { addCategory: () => Promise<never> }).addCategory = async () => {
      throw new Error('offline');
    };
    const result = await bringIn(guest, account.store, storage);
    expect(result.failed.map((s) => s.name)).toEqual(['Dummy Club']);
    expect(account.subs).toEqual([]);
    expect((await guest.subscriptions()).map((s) => s.name)).toEqual(['Dummy Club']);
  });
});

describe('asked once', () => {
  it('is remembered per account on this browser', () => {
    const storage = memoryStorage();
    markAskedToBringIn(storage, 'u1');
    expect(wasAskedToBringIn(storage, 'u1')).toBe(true);
    expect(wasAskedToBringIn(storage, 'u2')).toBe(false);
  });
});
