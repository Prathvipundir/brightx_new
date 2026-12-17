'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { Toaster } from '@/components/ui/overlay';
import { useAdmin } from '@/lib/store';
import { CommandPalette } from './command-palette';
import { Sidebar } from './sidebar';
import { Topbar } from './topbar';

/** Signed-in layout. Without a staff session it sends the visitor to the sign-in page. */
export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const hydrated = useAdmin((state) => state.hydrated);
  const signedIn = useAdmin((state) => Boolean(state.session));
  const loadNotifications = useAdmin((state) => state.loadNotifications);

  useEffect(() => {
    if (hydrated && !signedIn) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [hydrated, signedIn, pathname, router]);

  useEffect(() => {
    if (!signedIn) return;
    void loadNotifications();
    const timer = setInterval(() => void loadNotifications(), 60_000);
    return () => clearInterval(timer);
  }, [signedIn, loadNotifications]);

  return (
    <div className="flex min-h-dvh">
      <a
        href="#main"
        className="bg-accent text-on-accent sr-only z-50 rounded-md px-3 py-2 focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main id="main" className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 md:px-6 lg:px-8">
          {hydrated && signedIn ? children : null}
        </main>
      </div>
      <CommandPalette />
      <Toaster />
    </div>
  );
}
