'use client';

import {
  Bell,
  ChevronRight,
  CreditCard,
  History,
  LogOut,
  Menu as MenuIcon,
  Monitor,
  Moon,
  PackageX,
  PlugZap,
  RotateCcw,
  Search,
  Settings,
  ShoppingBag,
  Star,
  Sun,
  UserRound,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Fragment, useState } from 'react';
import { IconButton } from '@/components/ui/button';
import { Avatar, Kbd } from '@/components/ui/display';
import { Drawer, Menu, Popover } from '@/components/ui/overlay';
import { staffLogout } from '@/lib/api/client';
import { getResource, NAV } from '@/lib/resources';
import { makeCtx } from '@/lib/resources/ctx';
import { useAdmin, useCurrentUser } from '@/lib/store';
import type { AdminNotification } from '@/lib/types';
import { cn, timeAgo } from '@/lib/utils';
import { Logo, NavList } from './sidebar';

const STATIC: Record<string, string> = {
  '': 'Dashboard',
  reports: 'Reports & analytics',
  settings: 'Settings',
};

function useBreadcrumbs(): { label: string; href?: string }[] {
  const pathname = usePathname();
  const db = useAdmin((state) => state.db);
  const hydrated = useAdmin((state) => state.hydrated);
  const [first = '', second, third] = pathname.split('/').filter(Boolean);
  const crumbs: { label: string; href?: string }[] = [];
  const resource = getResource(first);
  if (!resource) {
    crumbs.push({ label: STATIC[first] ?? first });
    return crumbs;
  }
  const group = NAV.find((g) =>
    g.items.some((i) => i.href === `/${first}` || i.match?.includes(`/${first}`)),
  );
  if (group) crumbs.push({ label: group.label });
  crumbs.push({ label: resource.plural, href: second ? `/${first}` : undefined });
  if (second === 'new') crumbs.push({ label: `New ${resource.singular}` });
  else if (second) {
    const record = hydrated
      ? (makeCtx(db).get(resource.key, decodeURIComponent(second)) as
          ({ id: string } & Record<string, unknown>) | undefined)
      : undefined;
    const label = record ? resource.title(record, makeCtx(db)) : decodeURIComponent(second);
    crumbs.push({ label, href: third ? `/${first}/${second}` : undefined });
    if (third === 'edit') crumbs.push({ label: 'Edit' });
  }
  return crumbs;
}

function Breadcrumbs() {
  const crumbs = useBreadcrumbs();
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1.5 text-[13px]">
        {crumbs.map((crumb, index) => (
          <Fragment key={`${crumb.label}-${index}`}>
            {index > 0 && <ChevronRight className="text-fg-3 size-3.5 shrink-0" aria-hidden />}
            <li
              className={cn(
                'min-w-0 truncate',
                index === crumbs.length - 1 ? 'text-fg font-medium' : 'text-fg-3 hidden sm:block',
                index === 0 && crumbs.length > 2 && 'hidden md:block',
              )}
            >
              {crumb.href ? (
                <Link href={crumb.href} className="hover:text-fg">
                  {crumb.label}
                </Link>
              ) : (
                <span aria-current={index === crumbs.length - 1 ? 'page' : undefined}>
                  {crumb.label}
                </span>
              )}
            </li>
          </Fragment>
        ))}
      </ol>
    </nav>
  );
}

const NOTIFICATION_ICONS: Record<AdminNotification['kind'], typeof Bell> = {
  order: ShoppingBag,
  stock: PackageX,
  return: RotateCcw,
  review: Star,
  integration: PlugZap,
  payment: CreditCard,
};

function Notifications() {
  const notifications = useAdmin((state) => state.db.notifications);
  const hydrated = useAdmin((state) => state.hydrated);
  const markRead = useAdmin((state) => state.markNotificationRead);
  const markAll = useAdmin((state) => state.markAllNotificationsRead);
  const router = useRouter();
  const unread = hydrated ? notifications.filter((n) => !n.read).length : 0;
  return (
    <Popover
      width="w-[min(380px,calc(100vw-1.5rem))]"
      trigger={(props) => (
        <IconButton
          {...props}
          label={unread ? `Notifications (${unread} unread)` : 'Notifications'}
        >
          <Bell />
          {unread > 0 && (
            <span
              className="bg-danger ring-surface absolute top-1.5 right-1.5 size-2 rounded-full ring-2"
              aria-hidden
            />
          )}
        </IconButton>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center justify-between px-3 pt-2 pb-2">
            <p className="text-fg text-sm font-semibold">Notifications</p>
            {unread > 0 && (
              <button
                type="button"
                onClick={markAll}
                className="text-accent-text text-xs font-medium hover:underline"
              >
                Mark all as read
              </button>
            )}
          </div>
          <ul className="max-h-96 space-y-0.5 overflow-y-auto">
            {notifications.length === 0 && (
              <li className="text-fg-3 px-3 py-6 text-center text-sm">You’re all caught up.</li>
            )}
            {notifications.map((n) => {
              const Icon = NOTIFICATION_ICONS[n.kind];
              return (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => {
                      markRead(n.id);
                      close();
                      router.push(n.href);
                    }}
                    className={cn(
                      'hover:bg-surface-2 flex w-full gap-3 rounded-lg px-3 py-2.5 text-left',
                      !n.read && 'bg-accent-soft/30',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full',
                        n.kind === 'integration' || n.kind === 'stock'
                          ? 'bg-danger-soft text-danger'
                          : 'bg-surface-2 text-fg-2',
                      )}
                    >
                      <Icon className="size-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="text-fg block text-[13px] font-medium">{n.title}</span>
                      <span className="text-fg-2 block text-xs">{n.body}</span>
                      <span className="text-fg-3 mt-0.5 block text-[11px]">{timeAgo(n.at)}</span>
                    </span>
                    {!n.read && (
                      <span
                        className="bg-accent mt-2 size-2 shrink-0 rounded-full"
                        aria-label="Unread"
                      />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Popover>
  );
}

function ThemeMenu() {
  const theme = useAdmin((state) => state.theme);
  const setTheme = useAdmin((state) => state.setTheme);
  const Icon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;
  return (
    <Menu
      width="w-40"
      trigger={(props) => (
        <IconButton {...props} label="Change theme">
          <Icon />
        </IconButton>
      )}
      items={[
        {
          label: 'Light',
          icon: <Sun />,
          onSelect: () => setTheme('light'),
          hint: theme === 'light' ? '✓' : undefined,
        },
        {
          label: 'Dark',
          icon: <Moon />,
          onSelect: () => setTheme('dark'),
          hint: theme === 'dark' ? '✓' : undefined,
        },
        {
          label: 'System',
          icon: <Monitor />,
          onSelect: () => setTheme('system'),
          hint: theme === 'system' ? '✓' : undefined,
        },
      ]}
    />
  );
}

function UserMenu() {
  const user = useCurrentUser();
  const setSession = useAdmin((state) => state.setSession);
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  if (!user.id) return null;
  const role = user.department || 'Staff';
  const signOut = async () => {
    if (leaving) return;
    setLeaving(true);
    try {
      await staffLogout();
    } finally {
      // Sign out locally even if the API could not be reached.
      setSession(null);
      router.replace('/login');
    }
  };
  return (
    <Menu
      width="w-60"
      header={
        <div className="border-border mb-1 border-b px-2.5 pt-1.5 pb-2.5">
          <p className="text-fg text-[13px] font-medium">{user.name}</p>
          <p className="text-fg-3 truncate text-xs">{user.email}</p>
          <p className="text-fg-3 mt-1 text-[11px]">{role}</p>
        </div>
      }
      trigger={(props) => (
        <button
          {...props}
          type="button"
          aria-label="Account menu"
          className="hover:bg-surface-2 flex items-center gap-2 rounded-lg p-1 pr-2"
        >
          <Avatar name={user.name} size="sm" />
          <span className="hidden text-left leading-tight md:block">
            <span className="text-fg block text-[13px] font-medium">{user.name.split(' ')[0]}</span>
            <span className="text-fg-3 block text-[11px]">{role}</span>
          </span>
        </button>
      )}
      items={[
        { label: 'My profile', icon: <UserRound />, href: `/users/${user.id}` },
        { label: 'System settings', icon: <Settings />, href: '/settings' },
        { label: 'Audit logs', icon: <History />, href: '/audit-logs' },
        {
          label: leaving ? 'Signing out…' : 'Sign out',
          icon: <LogOut />,
          onSelect: () => void signOut(),
          separatorBefore: true,
        },
      ]}
    />
  );
}

export function Topbar() {
  const [mobileNav, setMobileNav] = useState(false);
  const openCommand = useAdmin((state) => state.setCommandOpen);
  return (
    <header className="bg-bg/85 border-border sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b px-4 backdrop-blur md:px-6">
      <IconButton label="Open menu" className="lg:hidden" onClick={() => setMobileNav(true)}>
        <MenuIcon />
      </IconButton>
      <div className="min-w-0 flex-1">
        <Breadcrumbs />
      </div>
      <button
        type="button"
        onClick={() => openCommand(true)}
        className="bg-surface border-border-strong text-fg-3 hover:text-fg-2 shadow-card hidden h-9 w-64 items-center gap-2 rounded-lg border px-3 text-[13px] md:flex"
      >
        <Search className="size-4" />
        <span className="flex-1 text-left">Search…</span>
        <Kbd>Ctrl K</Kbd>
      </button>
      <div className="flex items-center gap-1">
        <IconButton label="Search" className="md:hidden" onClick={() => openCommand(true)}>
          <Search />
        </IconButton>
        <ThemeMenu />
        <Notifications />
        <span className="bg-border mx-1 hidden h-6 w-px sm:block" aria-hidden />
        <UserMenu />
      </div>
      <Drawer open={mobileNav} onClose={() => setMobileNav(false)} side="left" width="max-w-72">
        <div className="flex h-14 items-center px-4">
          <Logo />
        </div>
        <div className="px-2.5 pb-6">
          <NavList onNavigate={() => setMobileNav(false)} />
        </div>
      </Drawer>
    </header>
  );
}
