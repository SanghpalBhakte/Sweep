import { describe, it, expect } from 'vitest';
import {
  buildSubscriptionInsertPayload,
  buildSubscriptionUpdatePayload,
} from './subscriptionPayloadBuilder';
import { CANONICAL_CATEGORIES } from '../constants/categories';
import { SubscriptionFormData } from '../types';

describe('Subscription payloads and built-in categories', () => {
  describe('Payload Builder Contract (Production Schema Guarantee)', () => {
    it('buildSubscriptionInsertPayload contains only verified production columns', () => {
      const form: SubscriptionFormData = {
        name: 'Netflix Premium',
        description: 'Family 4K plan',
        amount: 22.99,
        currency: 'USD',
        billing_cycle: 'monthly',
        status: 'active',
        category_id: '10000000-0000-0000-0000-000000000004',
        payment_method_id: '20000000-0000-0000-0000-000000000001',
        start_date: '2026-01-01',
        next_renewal_date: '2026-09-01',
        is_trial: false,
        reminder_offsets: [3, 1],
        value_rating: 'essential',
        cancel_url: 'https://netflix.com/cancel',
        notes: 'Shared with parents',
        // UI fields that MUST NOT reach database insert payload
        monthly_alternative_price: 25.0,
        previous_amount: 19.99,
        price_hike_reviewed_at: '2026-08-01T00:00:00Z',
        cancellation_reason: 'too_expensive',
        cancellation_effective_date: '2026-09-01',
      };

      const payload = buildSubscriptionInsertPayload('user-123', form);

      // Verify required production keys exist
      expect(payload.user_id).toBe('user-123');
      expect(payload.name).toBe('Netflix Premium');
      expect(payload.amount).toBe(22.99);
      expect(payload.monthly_amount).toBe(22.99);
      expect(payload.currency).toBe('USD');
      expect(payload.billing_cycle).toBe('monthly');
      expect(payload.status).toBe('active');
      expect(payload.category_id).toBe('10000000-0000-0000-0000-000000000004');
      expect(payload.payment_method_id).toBe('20000000-0000-0000-0000-000000000001');

      // Verify unconfirmed / missing database columns are NOT in payload
      expect((payload as any).cancellation_effective_date).toBeUndefined();
      expect((payload as any).monthly_alternative_price).toBeUndefined();
      expect((payload as any).previous_amount).toBeUndefined();
      expect((payload as any).price_hike_reviewed_at).toBeUndefined();
      expect((payload as any).cancellation_reason).toBeUndefined();
      expect((payload as any).cancellation_notes).toBeUndefined();
    });

    it('buildSubscriptionUpdatePayload contains only verified production columns and handles updates correctly', () => {
      const existing = {
        amount: 20,
        billing_cycle: 'monthly' as const,
      };

      const updates: Partial<SubscriptionFormData> = {
        amount: 25,
        category_id: '10000000-0000-0000-0000-000000000002',
        payment_method_id: '20000000-0000-0000-0000-000000000005',
        notes: 'Price adjustment',
        cancellation_effective_date: '2026-09-15',
        monthly_alternative_price: 30,
      };

      const payload = buildSubscriptionUpdatePayload(existing, updates);

      expect(payload.amount).toBe(25);
      expect(payload.monthly_amount).toBe(25);
      expect(payload.category_id).toBe('10000000-0000-0000-0000-000000000002');
      expect(payload.payment_method_id).toBe('20000000-0000-0000-0000-000000000005');
      expect(payload.notes).toBe('Price adjustment');
      expect((payload as any).cancellation_effective_date).toBeUndefined();
      expect((payload as any).monthly_alternative_price).toBeUndefined();
    });

    it('buildSubscriptionUpdatePayload sets category_id and payment_method_id to null when unassigned', () => {
      const existing = {
        amount: 20,
        billing_cycle: 'monthly' as const,
      };

      const updates: Partial<SubscriptionFormData> = {
        category_id: '',
        payment_method_id: '',
      };

      const payload = buildSubscriptionUpdatePayload(existing, updates);
      expect(payload.category_id).toBeNull();
      expect(payload.payment_method_id).toBeNull();
    });

    it('normalizes empty category_id and payment_method_id to null in insert', () => {
      const form: SubscriptionFormData = {
        name: 'GitHub Copilot',
        amount: 10,
        currency: 'USD',
        billing_cycle: 'monthly',
        status: 'active',
        start_date: '2026-08-01',
        next_renewal_date: '2026-09-01',
        is_trial: false,
        reminder_offsets: [3, 1],
        value_rating: 'useful',
        category_id: '',
        payment_method_id: '',
      };

      const payload = buildSubscriptionInsertPayload('user-123', form);
      expect(payload.category_id).toBeNull();
      expect(payload.payment_method_id).toBeNull();
    });
  });

  describe('Canonical Categories Contract', () => {
    it('contains all 14 required canonical categories in metadata', () => {
      const requiredNames = [
        'Software & Development',
        'Infrastructure & Cloud',
        'Productivity & Notes',
        'Media & Reading',
        'Health & Routine',
        'Utilities & Sync',
        'Education & Learning',
        'Finance & Money',
        'Food & Delivery',
        'Shopping & Commerce',
        'Travel & Transport',
        'Entertainment & Games',
        'Family & Home',
        'Other',
      ];

      const categoryNames = CANONICAL_CATEGORIES.map((c) => c.name);
      requiredNames.forEach((reqName) => {
        expect(categoryNames).toContain(reqName);
      });
      expect(CANONICAL_CATEGORIES.length).toBe(14);
    });

    it('each category has a unique stable ID, slug, color, and icon', () => {
      const ids = new Set<string>();
      const slugs = new Set<string>();

      CANONICAL_CATEGORIES.forEach((cat) => {
        expect(cat.id).toBeDefined();
        expect(cat.slug).toBeDefined();
        expect(cat.color).toBeDefined();
        expect(cat.icon).toBeDefined();
        expect(ids.has(cat.id)).toBe(false);
        expect(slugs.has(cat.slug)).toBe(false);
        ids.add(cat.id);
        slugs.add(cat.slug);
      });
    });
  });
});
