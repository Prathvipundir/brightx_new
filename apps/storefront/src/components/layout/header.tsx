'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Heart,
  Menu,
  Search,
  ShoppingBag,
  User,
  X,
} from 'lucide-react';
import { Container } from '@/components/ui/primitives';
import { useOverlay } from '@/components/ui/interactive';
import type { NavItem } from '@/lib/navigation';
import { useShop } from '@/lib/store';
import { cn } from '@/lib/utils';

export function Logo({ className, tone = 'dark' }: { className?: string; tone?: 'dark' | 'light' }) {
  return (
    <Link
      href="/"
      className={cn('font-display inline-flex items-baseline text-[26px] leading-none font-semibold tracking-tight md:text-[28px]', className)}
      aria-label="BrightX home"
    >
      <span className={tone === 'light' ? 'text-ivory' : 'text-forest'}>Bright</span>
      <span className={tone === 'light' ? 'text-mint' : 'text-sky'}>X</span>
    </Link>
  );
}

export function AnnouncementBar({ items: announcements }: { items: string[] }) {
  const [index, setIndex] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (announcements.length < 2) return;
    const timer = setInterval(() => setIndex((value) => (value + 1) % announcements.length), 5000);
    return () => clearInterval(timer);
  }, [announcements.length]);

  if (dismissed || !announcements.length) return null;
  const go = (direction: 1 | -1) =>
    setIndex((value) => (value + direction + announcements.length) % announcements.length);

  return (
    <div className="bg-forest text-ivory relative">
      <Container className="flex h-10 items-center justify-center gap-4">
        <button
          type="button"
          onClick={() => go(-1)}
          className="text-ivory/60 hover:text-ivory p-1"
          aria-label="Previous announcement"
        >
          <ChevronLeft className="size-3.5" />
        </button>
        <p
          key={index}
          className="animate-fade-in w-full max-w-md truncate text-center text-xs"
          aria-live="polite"
        >
          {announcements[index]}
        </p>
        <button
          type="button"
          onClick={() => go(1)}
          className="text-ivory/60 hover:text-ivory p-1"
          aria-label="Next announcement"
        >
          <ChevronRight className="size-3.5" />
        </button>
      </Container>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="text-ivory/60 hover:text-ivory absolute top-1/2 right-3 -translate-y-1/2 p-1 max-sm:hidden"
        aria-label="Dismiss announcements"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}

function CountBadge({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span className="animate-scale-in bg-forest text-ivory absolute -top-1 -right-1.5 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[9px] font-semibold">
      {count > 9 ? '9+' : count}
    </span>
  );
}

export function Header({ navigation }: { navigation: NavItem[] }) {
  const pathname = usePathname();
  const [mega, setMega] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const hydrated = useShop((state) => state.hydrated);
  const cartCount = useShop((state) => state.cart?.totals.itemCount ?? 0);
  const wishlistCount = useShop((state) => state.wishlist.length);
  const user = useShop((state) => state.user);
  const setCartOpen = useShop((state) => state.setCartOpen);
  const setSearchOpen = useShop((state) => state.setSearchOpen);

  // Close menus on navigation (state adjusted during render, not in an effect).
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setMega(null);
    setMobileOpen(false);
  }

  // Solid background after scrolling; hide on scroll down, reveal on scroll up.
  useEffect(() => {
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 8);
      setHidden(y > 400 && y > last + 4);
      if (y < last - 4) setHidden(false);
      last = y;
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const active = navigation.find((item) => item.label === mega && item.categories?.length);
  const iconButton = 'relative grid size-10 place-items-center rounded-full transition-colors hover:bg-mint-soft hover:text-forest';

  return (
    <>
      <header
        className={cn(
          'ease-premium sticky top-0 z-50 transition-[transform,background-color,box-shadow] duration-500',
          scrolled || mega
            ? 'bg-ivory/95 shadow-[0_1px_0_var(--color-line)] backdrop-blur-md'
            : 'bg-ivory',
          hidden && !mega && !mobileOpen && '-translate-y-full',
        )}
        onMouseLeave={() => setMega(null)}
      >
        <Container className="grid h-16 grid-cols-[1fr_auto_1fr] items-center gap-4 md:h-[72px] lg:grid-cols-[auto_1fr_auto] lg:gap-6">
          <div className="flex items-center gap-1">
            <span className="hidden lg:block">
              <Logo />
            </span>
            <button
              type="button"
              className={cn(iconButton, '-ml-2 lg:hidden')}
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="size-5" strokeWidth={1.5} />
            </button>
          </div>

          <span className="lg:hidden">
            <Logo />
          </span>

          <nav className="hidden justify-center lg:flex" aria-label="Main">
            <ul className="flex items-center">
              {navigation.map((item) => (
                <li key={item.label} onMouseEnter={() => setMega(item.categories ? item.label : null)}>
                  <Link
                    href={item.href}
                    className={cn(
                      'relative flex h-[72px] items-center gap-1 px-3 text-sm font-medium whitespace-nowrap transition-colors xl:px-4',
                      (pathname === item.href && !item.categories) || mega === item.label ? 'text-forest' : 'text-ink-soft hover:text-forest',
                    )}
                    aria-expanded={item.categories ? mega === item.label : undefined}
                    onFocus={() => setMega(item.categories ? item.label : null)}
                    onClick={item.categories ? (event) => { event.preventDefault(); setMega(mega === item.label ? null : item.label); } : undefined}
                  >
                    {item.label}
                    {item.categories && <ChevronDown className={cn('size-3.5 transition-transform', mega === item.label && 'rotate-180')} />}
                    <span
                      className={cn(
                        'bg-forest absolute inset-x-3 bottom-5 h-0.5 origin-left rounded-full transition-transform duration-300 xl:inset-x-4',
                        (pathname === item.href && !item.categories) || mega === item.label ? 'scale-x-100' : 'scale-x-0',
                      )}
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="flex items-center justify-end gap-0.5 md:gap-1">
            <button
              type="button"
              className={cn(iconButton, '2xl:flex 2xl:w-auto 2xl:gap-2 2xl:px-3')}
              onClick={() => setSearchOpen(true)}
              aria-label="Search"
            >
              <Search className="size-[18px]" strokeWidth={1.5} />
              <span className="hidden text-sm whitespace-nowrap 2xl:inline">
                Search
              </span>
            </button>
            <Link
              href={user ? '/account' : '/login'}
              className={cn(iconButton, 'max-sm:hidden')}
              aria-label={user ? 'My account' : 'Sign in'}
            >
              <User className="size-[18px]" strokeWidth={1.5} />
              {hydrated && user && (
                <span className="bg-success absolute right-1.5 bottom-2 size-1.5 rounded-full" />
              )}
            </Link>
            <Link
              href="/wishlist"
              className={cn(iconButton, 'max-sm:hidden')}
              aria-label={`Wishlist, ${hydrated ? wishlistCount : 0} items`}
            >
              <Heart className="size-[18px]" strokeWidth={1.5} />
              {hydrated && <CountBadge count={wishlistCount} />}
            </Link>
            <button
              type="button"
              className={cn(iconButton, '-mr-2')}
              onClick={() => setCartOpen(true)}
              aria-label={`Cart, ${hydrated ? cartCount : 0} items`}
            >
              <ShoppingBag className="size-[18px]" strokeWidth={1.5} />
              {hydrated && <CountBadge count={cartCount} />}
            </button>
          </div>
        </Container>

        {/* Mega menu */}
        <div
          className={cn(
            'border-line bg-ivory shadow-lift absolute inset-x-0 top-full hidden overflow-hidden border-t transition-[opacity,visibility] duration-300 lg:block',
            active ? 'visible opacity-100' : 'invisible opacity-0',
          )}
        >
          {active && <MegaMenu item={active} />}
        </div>
      </header>

      {mobileOpen && (
        <MobileMenu navigation={navigation} onClose={() => setMobileOpen(false)} signedIn={Boolean(user)} />
      )}
    </>
  );
}

function MegaMenu({ item }: { item: NavItem }) {
  return (
    <Container className="animate-fade-in py-8">
      <ul className="grid grid-cols-3 gap-4 xl:grid-cols-6">
        {item.categories?.map((category) => (
          <li key={category.href}>
            <Link href={category.href} className="group block text-center">
              <div className="bg-mint-soft relative aspect-square overflow-hidden rounded-[var(--radius-image)]">
                {category.image && (
                  <Image src={category.image} alt="" fill sizes="180px" className="object-contain p-4 transition-transform duration-500 group-hover:scale-105" />
                )}
              </div>
              <p className="group-hover:text-forest mt-3 text-sm font-medium">{category.name}</p>
              <p className="text-muted text-xs">{category.count} products</p>
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/products" className="text-forest mt-6 inline-block text-sm font-medium underline underline-offset-4">
        Shop all products
      </Link>
    </Container>
  );
}

function MobileMenu({
  navigation,
  onClose,
  signedIn,
}: {
  navigation: NavItem[];
  onClose: () => void;
  signedIn: boolean;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const close = useCallback(() => onClose(), [onClose]);
  useOverlay(true, close);

  return (
    <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal aria-label="Menu">
      <button
        type="button"
        className="animate-fade-in bg-ink/40 absolute inset-0"
        onClick={onClose}
        aria-label="Close menu"
      />
      <div className="animate-slide-in-left bg-ivory absolute inset-y-0 left-0 flex w-[88%] max-w-sm flex-col">
        <div className="border-line flex h-16 items-center justify-between border-b px-5">
          <Logo />
          <button type="button" onClick={onClose} className="p-2" aria-label="Close menu">
            <X className="size-5" />
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto px-5 py-4" aria-label="Mobile">
          <ul className="divide-line divide-y">
            {navigation.map((item) => (
              <li key={item.label}>
                {item.categories ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setExpanded(expanded === item.label ? null : item.label)}
                      className="flex w-full items-center justify-between py-4 text-lg font-medium"
                      aria-expanded={expanded === item.label}
                    >
                      {item.label}
                      <ChevronDown className={cn('size-4 transition-transform duration-300', expanded === item.label && 'rotate-180')} />
                    </button>
                    {expanded === item.label && (
                      <ul className="animate-fade-in grid grid-cols-2 gap-3 pb-5">
                        {item.categories.map((category) => (
                          <li key={category.href}>
                            <Link href={category.href} className="bg-mint-soft/70 flex items-center gap-2 rounded-xl p-2 text-sm">
                              {category.image && (
                                <span className="relative size-10 shrink-0">
                                  <Image src={category.image} alt="" fill sizes="40px" className="object-contain" />
                                </span>
                              )}
                              {category.name}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                ) : (
                  <Link href={item.href} className="block py-4 text-lg font-medium">
                    {item.label}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </nav>
        <div className="border-line bg-line grid grid-cols-2 gap-px border-t text-sm">
          <Link href={signedIn ? '/account' : '/login'} className="bg-ivory p-4">
            {signedIn ? 'My account' : 'Sign in'}
          </Link>
          <Link href="/track-order" className="bg-ivory p-4">
            Track order
          </Link>
          <Link href="/contact" className="bg-ivory p-4">
            Contact
          </Link>
          <Link href="/wishlist" className="bg-ivory p-4">
            Wishlist
          </Link>
        </div>
      </div>
    </div>
  );
}
