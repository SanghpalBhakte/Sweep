'use client';

import { Card, CardContent } from '@/components/ui/Card';
import { BringInPanel } from './BringInPanel';
import { useBringIn } from './useBringIn';

/** In Settings for as long as Guest subscriptions remain on this browser, asked or not. */
export function BringInSettingsCard() {
  const bring = useBringIn();
  if (!bring.ready || (bring.guestSubs.length === 0 && !bring.result)) return null;
  return (
    <Card>
      <CardContent className="p-4 sm:p-5 space-y-3">
        <h2 className="text-sm font-semibold text-foreground">Subscriptions on this browser</h2>
        <BringInPanel bring={bring} />
      </CardContent>
    </Card>
  );
}
