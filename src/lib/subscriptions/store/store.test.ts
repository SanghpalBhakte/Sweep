import { describe, expect, it, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';
import type { Subscription, SubscriptionFormData } from '@/lib/types';
import { CANONICAL_CATEGORIES } from '@/lib/constants/categories';
import { accountKeys, accountStore, forgetAccountCache } from './account';
import { GUEST_ID, GUEST_KEYS, guestStore } from './guest';
import { memoryStorage } from './storage';

vi.spyOn(console, 'error').mockImplementation(() => {});
vi.spyOn(console, 'warn').mockImplementation(() => {});

const today = new Date().toISOString().slice(0, 10);

const form = (overrides: Partial<SubscriptionFormData> = {}): SubscriptionFormData => ({
  name: 'Netflix',
  amount: 499,
  currency: 'INR',
  billing_cycle: 'monthly',
  status: 'active',
  category_id: null,
  start_date: '2026-01-01',
  next_renewal_date: '2099-01-10',
  is_trial: false,
  reminder_offsets: [3, 1],
  value_rating: 'useful',
  ...overrides,
});

const user = {
  id: 'user-1',
  email: 'asha@example.com',
  created_at: '2026-01-01T00:00:00Z',
  user_metadata: { full_name: 'Asha' },
} as unknown as User;

type Row = Record<string, unknown>;

/** Enough of a Supabase client for the store: one table per name, rows in memory. */
function fakeSupabase(tables: Record<string, Row[]> = {}, failing: string[] = []) {
  const calls: { table: string; op: string; payload?: Row }[] = [];
  return {
    tables,
    calls,
    from(table: string) {
      let op = 'select';
      let payload: Row | undefined;
      const filters: [string, unknown][] = [];
      const run = async (mode: 'many' | 'single' | 'maybe') => {
        calls.push({ table, op, payload });
        if (failing.includes(`${table}.${op}`)) return { data: null, error: { message: `${table} ${op} failed` } };
        const rows = (tables[table] ??= []);
        const match = (r: Row) => filters.every(([c, v]) => r[c] === v);
        let out: Row[] = [];
        if (op === 'select') out = rows.filter(match);
        if (op === 'insert') {
          const row = { id: `${table}-${rows.length + 1}`, created_at: '2026-12-01T00:00:00Z', ...payload };
          rows.push(row);
          out = [row];
        }
        if (op === 'update') {
          out = rows.filter(match);
          out.forEach((r) => Object.assign(r, payload));
        }
        if (op === 'upsert') {
          const existing = rows.find((r) => r.id === payload?.id);
          if (existing) Object.assign(existing, payload);
          else rows.push({ ...payload });
        }
        if (op === 'delete') tables[table] = rows.filter((r) => !match(r));
        const copy = (r: Row) => structuredClone(r);
        if (mode === 'many') return { data: out.map(copy), error: null };
        if (mode === 'single')
          return out.length === 1 ? { data: copy(out[0]), error: null } : { data: null, error: { message: 'not one row' } };
        return { data: out[0] ? copy(out[0]) : null, error: null };
      };
      const query = {
        select: () => query,
        order: () => query,
        eq: (column: string, value: unknown) => (filters.push([column, value]), query),
        insert: (row: Row) => ((op = 'insert'), (payload = row), query),
        update: (row: Row) => ((op = 'update'), (payload = row), query),
        upsert: (row: Row) => ((op = 'upsert'), (payload = row), run('many')),
        delete: () => ((op = 'delete'), query),
        single: () => run('single'),
        maybeSingle: () => run('maybe'),
        then: (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => run('many').then(resolve, reject),
      };
      return query;
    },
  };
}

describe('Guest store', () => {
  it('shows an older trial charging on its Trial end, not on an earlier billing date', async () => {
    const store = guestStore(memoryStorage());
    await store.addSubscription(form({ name: 'Dummy Old Trial', is_trial: true, trial_end_date: '2099-02-01', next_renewal_date: '2020-01-10' }));
    const [sub] = await store.subscriptions();
    expect(sub.next_renewal_date).toBe('2099-02-01');
  });

  it('adds, changes and deletes subscriptions in this browser', async () => {
    const storage = memoryStorage();
    const store = guestStore(storage);

    const created = await store.addSubscription(form({ amount: 1200, billing_cycle: 'yearly' }));
    expect(created.user_id).toBe(GUEST_ID);
    expect(created.monthly_amount).toBe(100);

    const updated = await store.updateSubscription(created.id, { billing_cycle: 'quarterly', amount: 300 });
    expect(updated.monthly_amount).toBe(100);
    expect(await store.subscriptions()).toEqual([updated]);

    await store.deleteSubscription(created.id);
    expect(await store.subscriptions()).toEqual([]);
    await expect(store.updateSubscription(created.id, { amount: 1 })).rejects.toThrow('not found');
  });

  it('moves renewal dates that passed to the next cycle, saves them, and lists soonest first', async () => {
    const storage = memoryStorage();
    const store = guestStore(storage);
    await store.addSubscription(form({ name: 'Later', next_renewal_date: '2099-05-01' }));
    await store.addSubscription(form({ name: 'Old', next_renewal_date: '2020-01-15' }));

    const [first, second] = await store.subscriptions();
    expect(first.name).toBe('Old');
    expect(first.next_renewal_date >= today).toBe(true);
    expect(second.name).toBe('Later');
    expect(store.cachedSubscriptions().find((s) => s.name === 'Old')?.next_renewal_date).toBe(first.next_renewal_date);
  });

  it("reads data saved under the app's old name, and Clear all data removes it too", async () => {
    const old = { ...form(), id: 'old-1', user_id: GUEST_ID, monthly_amount: 499 } as Subscription;
    const storage = memoryStorage({ sift_subscriptions_v1: [old], sift_statement_column_mappings_v1: [] });
    const store = guestStore(storage);
    expect((await store.subscriptions()).map((s) => s.id)).toEqual(['old-1']);

    await store.clearAll();
    expect(await store.subscriptions()).toEqual([]);
    expect(storage.data.size).toBe(0);
  });

  it('starts with the built-in categories and keeps new ones', async () => {
    const store = guestStore(memoryStorage());
    expect(await store.categories()).toEqual(CANONICAL_CATEGORIES);
    const created = await store.addCategory({ name: 'Side Projects' });
    expect(created.slug).toBe('side-projects');
    expect((await store.categories()).at(-1)).toEqual(created);
  });
});

describe('Account store', () => {
  const sub = (overrides: Row = {}) => ({ ...form(), id: 'sub-1', user_id: user.id, monthly_amount: 499, ...overrides });

  it('reads from Supabase and keeps a copy on the device for when Supabase fails', async () => {
    const storage = memoryStorage();
    const online = accountStore(fakeSupabase({ subscriptions: [sub()] }), user, storage);
    expect((await online.subscriptions()).map((s) => s.id)).toEqual(['sub-1']);

    const offline = accountStore(fakeSupabase({}, ['subscriptions.select']), user, storage);
    expect((await offline.subscriptions()).map((s) => s.id)).toEqual(['sub-1']);
  });

  it("never reads or overwrites a Guest's data in the same browser", async () => {
    const guestSub = { ...form(), id: 'guest-1', user_id: GUEST_ID } as Subscription;
    const storage = memoryStorage({ sweep_subscriptions_v1: [guestSub] });
    await accountStore(fakeSupabase({ subscriptions: [sub()] }), user, storage).subscriptions();
    forgetAccountCache(user.id, storage);

    expect((await guestStore(storage).subscriptions()).map((s) => s.id)).toEqual(['guest-1']);
    expect(storage.get(accountKeys(user.id).subscriptions)).toBeNull();
  });

  it('removes its own copy left in the Guest keys by older versions', async () => {
    const storage = memoryStorage({ sweep_subscriptions_v1: [sub()], sweep_profile_v1: { id: user.id } });
    await accountStore(fakeSupabase({ subscriptions: [sub()] }), user, storage).subscriptions();
    for (const key of Object.values(GUEST_KEYS).flat()) expect(storage.get(key)).toBeNull();
  });

  it('drops a link to a category or payment method that is not there, so the save still works', async () => {
    const shared = CANONICAL_CATEGORIES[0];
    const supabase = fakeSupabase({ categories: [{ ...shared }], payment_methods: [] });
    const store = accountStore(supabase, user, memoryStorage());

    const kept = await store.addSubscription(form({ category_id: shared.id, payment_method_id: 'gone' }));
    expect(kept.category_id).toBe(shared.id);
    expect(kept.payment_method_id).toBeNull();

    const dropped = await store.updateSubscription(kept.id, { category_id: 'deleted-category' });
    expect(dropped.category_id).toBeNull();
  });

  it('throws when a save fails, so nothing looks saved that is not', async () => {
    const storage = memoryStorage();
    const store = accountStore(
      fakeSupabase({}, ['categories.insert', 'profiles.upsert', 'subscriptions.insert', 'subscriptions.delete']),
      user,
      storage
    );
    await expect(store.addCategory({ name: 'Gym' })).rejects.toThrow('categories insert failed');
    await expect(store.updateProfile({ currency_preference: 'EUR' })).rejects.toThrow('profiles upsert failed');
    await expect(store.addSubscription(form())).rejects.toThrow('subscriptions insert failed');
    await expect(store.deleteSubscription('sub-1')).rejects.toThrow('subscriptions delete failed');
    expect((await store.profile()).currency_preference).not.toBe('EUR');
  });

  it('starts a new profile from the sign-in, and only sends timezone and UPI ID when they change', async () => {
    const supabase = fakeSupabase({ profiles: [] });
    const store = accountStore(supabase, user, memoryStorage());
    expect(await store.profile()).toMatchObject({ id: user.id, email: user.email, full_name: 'Asha' });

    await store.updateProfile({ currency_preference: 'INR' });
    await store.updateProfile({ timezone: 'Asia/Kolkata' });
    const upserts = supabase.calls.filter((c) => c.op === 'upsert').map((c) => c.payload ?? {});
    expect('timezone' in upserts[0]).toBe(false);
    expect(upserts[1].timezone).toBe('Asia/Kolkata');
    expect(supabase.tables.profiles[0]).toMatchObject({ currency_preference: 'INR', timezone: 'Asia/Kolkata' });
  });

  it('saves the Annual benchmark and its category overrides, and sends them only when changed', async () => {
    const supabase = fakeSupabase({ profiles: [] });
    const store = accountStore(supabase, user, memoryStorage());
    await store.updateProfile({ currency_preference: 'INR' });
    await store.updateProfile({ annual_benchmark_percent: 20, category_annual_benchmarks: { cat1: 25 } });
    const upserts = supabase.calls.filter((c) => c.op === 'upsert').map((c) => c.payload ?? {});
    expect('annual_benchmark_percent' in upserts[0]).toBe(false);
    expect('category_annual_benchmarks' in upserts[0]).toBe(false);
    expect(supabase.tables.profiles[0]).toMatchObject({
      annual_benchmark_percent: 20,
      category_annual_benchmarks: { cat1: 25 },
    });
    expect(await store.profile()).toMatchObject({ annual_benchmark_percent: 20 });
  });

  it("clears only this person's rows and device copy", async () => {
    const storage = memoryStorage({ sweep_subscriptions_v1: [{ id: 'guest-1', user_id: GUEST_ID }] });
    const supabase = fakeSupabase({ subscriptions: [sub(), sub({ id: 'other', user_id: 'user-2' })] });
    const store = accountStore(supabase, user, storage);
    await store.subscriptions();

    await store.clearAll();
    expect(supabase.tables.subscriptions.map((r) => r.id)).toEqual(['other']);
    expect(store.cachedSubscriptions()).toEqual([]);
    expect(storage.get('sweep_subscriptions_v1')).not.toBeNull();
  });
});
