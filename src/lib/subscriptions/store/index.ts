import type { User } from '@supabase/supabase-js';
import type {
  Category,
  PaymentMethod,
  Profile,
  Subscription,
  SubscriptionFormData,
} from '@/lib/types';
import { createClient } from '@/lib/supabase/client';
import { accountStore } from './account';
import { guestStore } from './guest';
import { browserStorage, type DeviceStorage } from './storage';

export interface NewCategory {
  name: string;
  slug?: string;
  color?: string;
  icon?: string;
}

export interface NewPaymentMethod {
  name: string;
  type: string;
  last4?: string | null;
  color?: string | null;
  is_default?: boolean;
}

/**
 * Subscription store: where one person's subscriptions, categories, payment
 * methods and profile live. A Guest's live only in this browser; an account's
 * live in Supabase, with a copy in this browser for offline reads. Which one is
 * chosen once, at sign-in (`storeFor`), so nothing else asks "guest or signed in?".
 *
 * Reads never throw: when Supabase can't be reached they return the copy on this
 * device. Writes throw when they didn't save, so nothing looks saved that isn't.
 */
export interface SubscriptionStore {
  /** Subscriptions saved on this device, to show before the first load finishes. */
  cachedSubscriptions(): Subscription[];
  /** Soonest renewal first. Renewal dates that already passed are moved to the next cycle. */
  subscriptions(): Promise<Subscription[]>;
  categories(): Promise<Category[]>;
  /** The person's own payment methods plus the built-in ones. */
  paymentMethods(): Promise<PaymentMethod[]>;
  profile(): Promise<Profile>;

  addSubscription(form: SubscriptionFormData): Promise<Subscription>;
  updateSubscription(id: string, updates: Partial<SubscriptionFormData>): Promise<Subscription>;
  deleteSubscription(id: string): Promise<void>;
  addCategory(input: NewCategory): Promise<Category>;
  addPaymentMethod(input: NewPaymentMethod): Promise<PaymentMethod>;
  updateProfile(updates: Partial<Profile>): Promise<Profile>;
  /** Adds a few sample subscriptions for someone starting with an empty list. */
  addStarterSubscriptions(): Promise<void>;
  /** Deletes everything this person saved, here and in their account. */
  clearAll(): Promise<void>;
}

/** The store for whoever is signed in, or the Guest store when nobody is. */
export function storeFor(user: User | null, storage: DeviceStorage = browserStorage): SubscriptionStore {
  const supabase = user ? createClient() : null;
  return supabase && user ? accountStore(supabase, user, storage) : guestStore(storage);
}

export { forgetAccountCache } from './account';
export { browserStorage, memoryStorage, type DeviceStorage } from './storage';
