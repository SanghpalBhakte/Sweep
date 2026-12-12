'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { Header } from './Header';
import { MobileNav } from './MobileNav';
import { DesktopSidebar } from './DesktopSidebar';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
// Catches the browser's install offer early, before the install card mounts
import '@/lib/utils/installPrompt';

// Dynamically import non-critical modals and client managers to reduce critical First Load JS
const AddSubscriptionModal = dynamic(
  () => import('../subscriptions/AddSubscriptionModal').then((m) => m.AddSubscriptionModal),
  { ssr: false }
);

const ReminderGuide = dynamic(
  () => import('@/components/reminders/ReminderGuide').then((m) => m.ReminderGuide),
  { ssr: false }
);

const BringInOffer = dynamic(
  () => import('@/components/account/BringInOffer').then((m) => m.BringInOffer),
  { ssr: false }
);

const ServiceWorkerManager = dynamic(
  () => import('@/components/pwa/ServiceWorkerManager').then((m) => m.ServiceWorkerManager),
  { ssr: false }
);

export function AppShell({ children }: { children: React.ReactNode }) {
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Remember that this browser has opened the app, so middleware skips the
  // landing page next time (guests have no auth cookie to go by).
  useEffect(() => {
    document.cookie = 'sweep_app=1; path=/; max-age=31536000; samesite=lax';
  }, []);

  useKeyboardShortcuts({
    onOpenAddModal: () => setIsAddModalOpen(true),
    isModalOpen: isAddModalOpen,
  });

  return (
    <div className="h-dvh w-full flex flex-row bg-background text-foreground overflow-hidden">
      {/* 1. Pinned Desktop Sidebar (scrolls independently only if viewport is too short) */}
      <DesktopSidebar />

      {/* 2. Primary Single Vertical Scroll Region for the Application Workspace */}
      <div className="flex-1 flex flex-col min-w-0 h-dvh overflow-y-auto overflow-x-hidden bg-background">
        <Header />
        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-12 min-w-0">
          {children}
        </main>
      </div>

      {/* 3. Mobile Navigation Bottom Bar */}
      <MobileNav />

      {/* Mobile "Add" lives in the sticky header. The old floating + button duplicated it
          and covered the last row of content. */}

      {/* 5. Global Quick Add Subscription Modal (keyboard shortcut "N") */}
      {isAddModalOpen && (
        <AddSubscriptionModal
          isOpen={isAddModalOpen}
          onClose={() => setIsAddModalOpen(false)}
        />
      )}

      {/* 6. Non-intrusive PWA update notification banner */}
      <ServiceWorkerManager />

      {/* 7. "Make sure reminders arrive" steps, opened after turning reminders on */}
      <ReminderGuide />

      {/* 8. After sign-in on a browser with Guest subscriptions: offer once to Bring them in */}
      <BringInOffer />
    </div>
  );
}
