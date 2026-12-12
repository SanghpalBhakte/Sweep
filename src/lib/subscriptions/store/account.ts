// A signed-in person's store: Supabase, with a copy on this device for offline reads.
import type { User } from '@supabase/supabase-js';
import type { Category, PaymentMethod, Profile, Subscription } from '@/lib/types';
import { CANONICAL_CATEGORIES } from '@/lib/constants/categories';
import { withBuiltinPaymentMethods } from '@/lib/constants/paymentMethods';
import { DEFAULT_REMINDER_DAYS } from '@/lib/reminders/schedule';
import {
  buildSubscriptionInsertPayload,
  buildSubscriptionUpdatePayload,
} from '@/lib/services/subscriptionPayloadBuilder';
import { getDefaultCurrency } from '@/lib/utils/currency';
import { resolveCategoryDefaultColor } from '@/lib/utils/backup';
import type { SubscriptionStore } from './index';
import { GUEST_KEYS } from './guest';
import { readJson, writeJson, type DeviceStorage } from './storage';
import {
  DEVICE_KEYS,
  categorySlug,
  paymentMethodType,
  rollRenewalsForward,
  soonestFirst,
  starterForms,
} from './shared';

/** The part of a Supabase client the store uses, so tests can pass an in-memory one. */
export interface SupabaseTables {
  // The generated table types don't cover the joined selects used here.
  from(table: string): any;
}

const WITH_LINKS = '*, category:categories(*), payment_method:payment_methods(*)';

/** This person's copy on the device, kept apart from any Guest data in the same browser. */
export function accountKeys(userId: string) {
  return {
    subscriptions: `sweep_account_${userId}_subscriptions_v1`,
    categories: `sweep_account_${userId}_categories_v1`,
    paymentMethods: `sweep_account_${userId}_payment_methods_v1`,
    profile: `sweep_account_${userId}_profile_v1`,
  };
}

/** Removes a person's device copy. Their Guest data, if any, stays. */
export function forgetAccountCache(userId: string, storage: DeviceStorage): void {
  for (const key of Object.values(accountKeys(userId))) storage.remove(key);
}

interface DbError {
  message?: string;
  code?: string;
  details?: string;
  hint?: string;
}

function failed(operation: string, error: DbError | null, fallback: string): Error {
  console.error(`Supabase ${operation} error:`, {
    code: error?.code,
    message: error?.message,
    details: error?.details,
    hint: error?.hint,
  });
  return new Error(error?.message || fallback);
}

export function accountStore(supabase: SupabaseTables, user: User, storage: DeviceStorage): SubscriptionStore {
  const keys = accountKeys(user.id);
  const cached = <T>(key: string, fallback: T) => readJson(storage, [key], fallback);
  const cache = (key: string, value: unknown) => writeJson(storage, key, value);

  const metadataProfile = (): Profile => ({
    id: user.id,
    email: user.email || '',
    full_name: (user.user_metadata?.full_name as string) || '',
    currency_preference: getDefaultCurrency(),
    theme_preference: 'paper-ledger',
    default_reminder_days: DEFAULT_REMINDER_DAYS,
    created_at: user.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  });

  /**
   * Before accounts had their own keys, their copy sat in the Guest keys. Remove
   * it once, so signing out doesn't show this person's data as Guest data.
   */
  const forgetOldSharedCopy = () => {
    const subs = readJson<Subscription[]>(storage, GUEST_KEYS.subscriptions, []);
    const profile = readJson<Profile | null>(storage, GUEST_KEYS.profile, null);
    if (profile?.id !== user.id && !subs.some((s) => s.user_id === user.id)) return;
    for (const key of Object.values(GUEST_KEYS).flat()) storage.remove(key);
  };

  /** A link to a category or payment method that isn't there would fail the save, so it's dropped. */
  const dropMissingLinks = async (payload: { category_id?: string | null; payment_method_id?: string | null }) => {
    for (const [column, table] of [
      ['category_id', 'categories'],
      ['payment_method_id', 'payment_methods'],
    ] as const) {
      if (!payload[column]) continue;
      const { data } = await supabase.from(table).select('id').eq('id', payload[column]).maybeSingle();
      if (!data) payload[column] = null;
    }
  };

  const cachedSubscriptions = () => cached<Subscription[]>(keys.subscriptions, []);
  const replaceCached = (sub: Subscription) =>
    cache(keys.subscriptions, [sub, ...cachedSubscriptions().filter((s) => s.id !== sub.id)]);

  const store: SubscriptionStore = {
    cachedSubscriptions,

    async subscriptions() {
      let items: Subscription[];
      try {
        const { data, error } = await supabase.from('subscriptions').select(WITH_LINKS).eq('user_id', user.id);
        if (error || !data) throw error;
        items = data as Subscription[];
        cache(keys.subscriptions, items);
        forgetOldSharedCopy();
      } catch (err) {
        console.error('Could not load subscriptions, showing the copy on this device:', err);
        items = cachedSubscriptions();
      }
      return soonestFirst(rollRenewalsForward(items).subscriptions);
    },

    async categories() {
      try {
        const { data, error } = await supabase
          .from('categories')
          .select('id, user_id, name, slug, color, icon, created_at')
          .order('name', { ascending: true });
        if (error || !data) throw error;
        cache(keys.categories, data);
        return data as Category[];
      } catch (err) {
        console.warn('Could not load categories, showing the copy on this device:', err);
        const saved = cached<Category[]>(keys.categories, []);
        return saved.length > 0 ? saved : CANONICAL_CATEGORIES;
      }
    },

    async paymentMethods() {
      try {
        const { data, error } = await supabase
          .from('payment_methods')
          .select('id, user_id, name, type, last4, color, is_default, created_at')
          .order('is_default', { ascending: false })
          .order('name', { ascending: true });
        if (error || !data) throw error;
        cache(keys.paymentMethods, data);
        return withBuiltinPaymentMethods(data as PaymentMethod[]);
      } catch (err) {
        console.warn('Could not load payment methods, showing the copy on this device:', err);
        return withBuiltinPaymentMethods(cached<PaymentMethod[]>(keys.paymentMethods, []));
      }
    },

    async profile() {
      try {
        const { data, error } = await supabase.from('profiles').select('*').eq('id', user.id).maybeSingle();
        if (error) throw error;
        // No row yet right after sign-up: start from what the sign-in knows
        const profile = (data as Profile | null) ?? metadataProfile();
        cache(keys.profile, profile);
        return profile;
      } catch (err) {
        console.warn('Could not load profile, showing the copy on this device:', err);
        return cached<Profile | null>(keys.profile, null) ?? metadataProfile();
      }
    },

    async addSubscription(form) {
      const payload = buildSubscriptionInsertPayload(user.id, form);
      await dropMissingLinks(payload);
      const { data, error } = await supabase.from('subscriptions').insert(payload).select(WITH_LINKS).single();
      if (error || !data) throw failed('subscription insert', error, 'Failed to save subscription.');
      replaceCached(data as Subscription);
      return data as Subscription;
    },

    async updateSubscription(id, updates) {
      const { data: existing, error: readError } = await supabase
        .from('subscriptions')
        .select(WITH_LINKS)
        .eq('id', id)
        .single();
      if (readError || !existing) throw new Error('Subscription not found');
      const payload = buildSubscriptionUpdatePayload(existing as Subscription, updates);
      await dropMissingLinks(payload);
      const { data, error } = await supabase
        .from('subscriptions')
        .update(payload)
        .eq('id', id)
        .select(WITH_LINKS)
        .single();
      if (error || !data) throw failed('subscription update', error, 'Failed to update subscription.');
      replaceCached(data as Subscription);
      return data as Subscription;
    },

    async deleteSubscription(id) {
      const { error } = await supabase.from('subscriptions').delete().eq('id', id);
      if (error) throw failed('subscription delete', error, 'Failed to delete subscription.');
      cache(keys.subscriptions, cachedSubscriptions().filter((s) => s.id !== id));
    },

    async addCategory(input) {
      const slug = categorySlug(input.name, input.slug);
      const { data, error } = await supabase
        .from('categories')
        .insert({
          user_id: user.id,
          name: input.name.trim(),
          slug,
          color: resolveCategoryDefaultColor(input.color, input.name || slug),
          icon: input.icon || 'folder',
        })
        .select()
        .single();
      if (error || !data) throw failed('category insert', error, 'Failed to save category.');
      const created = data as Category;
      cache(keys.categories, [created, ...cached<Category[]>(keys.categories, []).filter((c) => c.id !== created.id)]);
      return created;
    },

    async addPaymentMethod(input) {
      const { data, error } = await supabase
        .from('payment_methods')
        .insert({
          user_id: user.id,
          name: input.name.trim(),
          type: paymentMethodType(input.type),
          last4: input.last4?.trim() || null,
          color: input.color?.trim() || null,
          is_default: Boolean(input.is_default),
        })
        .select()
        .single();
      if (error || !data) throw failed('payment method insert', error, 'Failed to save payment method.');
      const created = data as PaymentMethod;
      cache(keys.paymentMethods, [
        created,
        ...cached<PaymentMethod[]>(keys.paymentMethods, []).filter((p) => p.id !== created.id),
      ]);
      return created;
    },

    async updateProfile(updates) {
      const current = await store.profile();
      const updated: Profile = { ...current, ...updates, updated_at: new Date().toISOString() };
      const { error } = await supabase.from('profiles').upsert({
        id: user.id,
        email: user.email || current.email,
        full_name: updated.full_name,
        currency_preference: updated.currency_preference,
        theme_preference: updated.theme_preference,
        default_reminder_days: updated.default_reminder_days,
        notifications_enabled: updated.notifications_enabled !== false,
        notify_renewals: updated.notify_renewals !== false,
        notify_trials: updated.notify_trials !== false,
        // Only when changed, so a profile read from the sign-in alone can't blank them
        ...(updates.timezone !== undefined && { timezone: updates.timezone }),
        ...(updates.upi_id !== undefined && { upi_id: updates.upi_id || null }),
        ...(updates.annual_benchmark_percent !== undefined && {
          annual_benchmark_percent: updates.annual_benchmark_percent,
        }),
        ...(updates.category_annual_benchmarks !== undefined && {
          category_annual_benchmarks: updates.category_annual_benchmarks,
        }),
        updated_at: updated.updated_at,
      });
      if (error) throw failed('profile save', error, 'Failed to save your settings.');
      cache(keys.profile, updated);
      return updated;
    },

    async addStarterSubscriptions() {
      for (const form of starterForms()) await store.addSubscription(form);
    },

    async clearAll() {
      for (const table of ['subscriptions', 'categories', 'payment_methods']) {
        const { error } = await supabase.from(table).delete().eq('user_id', user.id);
        if (error) throw failed(`${table} clear`, error, 'Failed to delete your data.');
      }
      forgetAccountCache(user.id, storage);
      for (const key of DEVICE_KEYS) storage.remove(key);
    },
  };
  return store;
}
