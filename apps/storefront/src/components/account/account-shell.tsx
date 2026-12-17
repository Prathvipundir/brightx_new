'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { Award, Heart, LayoutGrid, LogOut, MapPin, Package, RotateCcw, User } from 'lucide-react';
import { Container, Skeleton } from '@/components/ui/primitives';
import { useHydrated } from '@/components/ui/interactive';
import { useShop } from '@/lib/store';
import { cn, initials } from '@/lib/utils';

const links = [
  { href: '/account', label: 'Overview', icon: LayoutGrid },
  { href: '/account/orders', label: 'My orders', icon: Package },
  { href: '/returns', label: 'Returns & refunds', icon: RotateCcw },
  { href: '/account/addresses', label: 'Addresses', icon: MapPin },
  { href: '/account/profile', label: 'Profile', icon: User },
  { href: '/account/rewards', label: 'Rewards', icon: Award },
  { href: '/wishlist', label: 'Wishlist', icon: Heart },
];

/** Shared frame for signed-in pages: redirects to sign in when there is no session. */
export function AccountShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const hydrated = useHydrated();
  const user = useShop((state) => state.user);
  const logout = useShop((state) => state.logout);
  const toast = useShop((state) => state.toast);

  useEffect(() => {
    if (hydrated && !user) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [hydrated, user, router, pathname]);

  if (!hydrated || !user) {
    return (
      <Container className="grid gap-10 py-12 lg:grid-cols-[260px_1fr]">
        <Skeleton className="h-96" />
        <div className="space-y-6">
          <Skeleton className="h-14 w-1/2" />
          <Skeleton className="h-64" />
        </div>
      </Container>
    );
  }

  return (
    <Container className="grid gap-10 pt-8 pb-24 md:pt-12 lg:grid-cols-[260px_1fr] lg:gap-16">
      <aside>
        <div className="border-line flex items-center gap-4 border-b pb-6">
          <span className="bg-ink font-display text-ivory grid size-12 shrink-0 place-items-center rounded-full text-xl">
            {initials(user.name)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-medium">{user.name}</p>
            <p className="text-muted truncate text-xs">{user.email}</p>
          </div>
        </div>
        <nav
          aria-label="Account"
          className="-mx-5 mt-4 flex scrollbar-none gap-1 overflow-x-auto px-5 lg:mx-0 lg:flex-col lg:px-0"
        >
          {links.map(({ href, label, icon: Icon }) => {
            const active = href === '/account' ? pathname === href : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex shrink-0 items-center gap-3 px-4 py-3 text-sm transition-colors',
                  active ? 'bg-ink text-ivory' : 'text-ink-soft hover:bg-sand',
                )}
              >
                <Icon className="size-4" strokeWidth={1.5} /> {label}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={() => {
              logout();
              toast({ title: 'You have signed out', description: 'See you soon.' });
              router.push('/');
            }}
            className="text-muted hover:bg-sand hover:text-ink flex shrink-0 items-center gap-3 px-4 py-3 text-sm transition-colors"
          >
            <LogOut className="size-4" strokeWidth={1.5} /> Sign out
          </button>
        </nav>
      </aside>
      <div className="animate-fade-in min-w-0">{children}</div>
    </Container>
  );
}

export function AccountHeading({
  title,
  description,
  action,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="border-line mb-10 flex flex-wrap items-end justify-between gap-6 border-b pb-6">
      <div>
        <h1 className="font-display text-display-sm">{title}</h1>
        {description && <p className="text-muted mt-2 text-sm">{description}</p>}
      </div>
      {action}
    </div>
  );
}
