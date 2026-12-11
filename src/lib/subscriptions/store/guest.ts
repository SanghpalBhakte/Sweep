// Guest: someone using Sweep without signing in. Everything lives in this browser.
import type { Category, PaymentMethod, Profile, Subscription } from '@/lib/types';
import { CANONICAL_CATEGORIES } from '@/lib/constants/categories';
import { withBuiltinPaymentMethods } from '@/lib/constants/paymentMethods';
import { defaultProfile, mockSubscriptions } from '@/lib/mock/sampleData';
import { getDefaultCurrency } from '@/lib/utils/currency';
import { resolveCategoryDefaultColor } from '@/lib/utils/backup';
import { monthlyCost } from '../cost';
import type { SubscriptionStore } from './index';
import { readJson, writeJson, type DeviceStorage } from './storage';
import {
  DEVICE_KEYS,
  categorySlug,
  newId,
  paymentMethodType,
  rollRenewalsForward,
  soonestFirst,
} from './shared';

/** The first key is written; the second is read from the app's old name (Sift). */
export const GUEST_KEYS = {
  subscriptions: ['sweep_subscriptions_v1', 'sift_subscriptions_v1'],
  categories: ['sweep_categories_v1', 'sift_categories_v1'],
  paymentMethods: ['sweep_payment_methods_v1', 'sift_payment_methods_v1'],
  profile: ['sweep_profile_v1', 'sift_profile_v1'],
};

export const GUEST_ID = defaultProfile.id;

export function guestStore(storage: DeviceStorage): SubscriptionStore {
  const read = <T>(keys: string[], fallback: T) => readJson(storage, keys, fallback);
  const write = (keys: string[], value: unknown) => writeJson(storage, keys[0], value);

  const savedSubscriptions = () => read<Subscription[]>(GUEST_KEYS.subscriptions, []);
  const savedCategories = () => {
    const saved = read<Category[]>(GUEST_KEYS.categories, []);
    return saved.length > 0 ? saved : CANONICAL_CATEGORIES;
  };
  const savedPaymentMethods = () => read<PaymentMethod[]>(GUEST_KEYS.paymentMethods, []);
  const savedProfile = () =>
    read<Profile>(GUEST_KEYS.profile, { ...defaultProfile, currency_preference: getDefaultCurrency() });

  return {
    cachedSubscriptions: savedSubscriptions,

    async subscriptions() {
      const { subscriptions, changed } = rollRenewalsForward(savedSubscriptions());
      if (changed) write(GUEST_KEYS.subscriptions, subscriptions);
      return soonestFirst(subscriptions);
    },

    async categories() {
      return savedCategories();
    },

    async paymentMethods() {
      return withBuiltinPaymentMethods(savedPaymentMethods());
    },

    async profile() {
      return savedProfile();
    },

    async addSubscription(form) {
      const now = new Date().toISOString();
      const created: Subscription = {
        ...form,
        id: newId('sub'),
        user_id: GUEST_ID,
        monthly_amount: monthlyCost(form),
        created_at: now,
        updated_at: now,
      };
      write(GUEST_KEYS.subscriptions, [created, ...savedSubscriptions()]);
      return created;
    },

    async updateSubscription(id, updates) {
      const all = savedSubscriptions();
      const existing = all.find((s) => s.id === id);
      if (!existing) throw new Error('Subscription not found');
      const merged = { ...existing, ...updates };
      const updated: Subscription = {
        ...merged,
        amount: Number(merged.amount),
        monthly_amount: monthlyCost({ ...merged, amount: Number(merged.amount) }),
        updated_at: new Date().toISOString(),
      };
      write(GUEST_KEYS.subscriptions, all.map((s) => (s.id === id ? updated : s)));
      return updated;
    },

    async deleteSubscription(id) {
      write(GUEST_KEYS.subscriptions, savedSubscriptions().filter((s) => s.id !== id));
    },

    async addCategory(input) {
      const slug = categorySlug(input.name, input.slug);
      const created: Category = {
        id: newId('cat'),
        user_id: null,
        name: input.name.trim(),
        slug,
        color: resolveCategoryDefaultColor(input.color, input.name || slug),
        icon: input.icon || 'folder',
        created_at: new Date().toISOString(),
      };
      write(GUEST_KEYS.categories, [...savedCategories(), created]);
      return created;
    },

    async addPaymentMethod(input) {
      const created: PaymentMethod = {
        id: newId('pm'),
        user_id: GUEST_ID,
        name: input.name.trim(),
        type: paymentMethodType(input.type),
        last4: input.last4?.trim() || null,
        color: input.color?.trim() || null,
        is_default: Boolean(input.is_default),
        created_at: new Date().toISOString(),
      };
      write(GUEST_KEYS.paymentMethods, [created, ...savedPaymentMethods()]);
      return created;
    },

    async updateProfile(updates) {
      const updated: Profile = { ...savedProfile(), ...updates, updated_at: new Date().toISOString() };
      write(GUEST_KEYS.profile, updated);
      return updated;
    },

    async addStarterSubscriptions() {
      write(GUEST_KEYS.subscriptions, mockSubscriptions);
    },

    async clearAll() {
      // The old name's keys go too, or they would be read again as soon as the new ones are gone.
      for (const key of [...Object.values(GUEST_KEYS).flat(), ...DEVICE_KEYS]) storage.remove(key);
    },
  };
}
