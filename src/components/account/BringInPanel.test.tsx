// What a person reads when offered Bring in, and after it. Dummy data; nothing is saved.
import React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Subscription } from '@/lib/types';
import { BringInPanel } from './BringInPanel';

const sub = (name: string) => ({ name }) as Subscription;
const text = (html: string) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').trim();

const bring = (over: object = {}) =>
  ({
    plan: { toCopy: [sub('Dummy Cloud')], skipped: [sub('Spotify Premium')] },
    guestSubs: [sub('Dummy Cloud'), sub('Spotify Premium')],
    running: false,
    result: null,
    run: async () => {},
    ...over,
  }) as never;

describe('BringInPanel', () => {
  it('asks first, names what is left out, and says the Guest copy goes', () => {
    const t = text(renderToString(<BringInPanel bring={bring()} onNotNow={() => {}} />));
    expect(t).toContain('Bring your 2 subscriptions from this browser into your account?');
    expect(t).toContain('Already in your account, so not copied: Spotify Premium.');
    expect(t).toContain("this browser's Guest list is cleared, including the ones not copied");
    expect(t).toContain('Bring in 1');
    expect(t).toContain('Not now');
  });

  it('says nothing was removed when a copy failed', () => {
    const t = text(
      renderToString(<BringInPanel bring={bring({ result: { added: [], skipped: [], failed: [sub('Dummy Cloud')] } })} />)
    );
    expect(t).toContain("Dummy Cloud didn't save. Nothing was removed from this browser");
  });
});
