'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, Check } from 'lucide-react';
import { Logo } from '@/components/layout/header';
import { Container } from '@/components/ui/primitives';
import { apiRequest, errorMessage } from '@/lib/api/http';
import { useShop } from '@/lib/store';
import type { Category, PublicConfig } from '@/lib/types';
import { cn } from '@/lib/utils';

const staticColumns = [
  {
    title: 'Help',
    links: [
      { label: 'Track your order', href: '/track-order' },
      { label: 'Returns', href: '/returns' },
      { label: 'FAQ', href: '/faq' },
      { label: 'Contact us', href: '/contact' },
    ],
  },
  {
    title: 'BrightX',
    links: [
      { label: 'About BrightX', href: '/about' },
      { label: 'My account', href: '/account' },
      { label: 'Wishlist', href: '/wishlist' },
    ],
  },
];

/** Readable name for a social profile URL. */
function socialName(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    const name = host.split('.')[0] ?? host;
    return name === 'x' ? 'X' : name.charAt(0).toUpperCase() + name.slice(1);
  } catch {
    return url;
  }
}

export function NewsletterForm({ tone = 'dark', source = 'footer' }: { tone?: 'dark' | 'light'; source?: string }) {
  const toast = useShop((state) => state.toast);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const { data } = await apiRequest<{ alreadySubscribed: boolean }>('/newsletter/subscribe', {
        method: 'POST',
        body: { email, source },
      });
      setDone(true);
      toast({
        title: data.alreadySubscribed ? 'You are already subscribed' : 'You are on the list',
        description: 'Thank you for subscribing to BrightX updates.',
        tone: 'success',
      });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const dark = tone === 'dark';
  if (done) {
    return (
      <p
        className={cn(
          'animate-fade-in flex items-center gap-3 py-3 text-sm',
          dark ? 'text-ivory' : 'text-ink',
        )}
      >
        <span className="bg-mint text-forest-dark grid size-7 place-items-center rounded-full">
          <Check className="size-4" />
        </span>
        Thank you for subscribing.
      </p>
    );
  }
  return (
    <form onSubmit={(event) => void submit(event)} noValidate>
      <div
        className={cn(
          'flex border-b transition-colors focus-within:border-current',
          dark ? 'border-ivory/30' : 'border-ink/30',
        )}
      >
        <label htmlFor={`newsletter-${tone}`} className="sr-only">
          Email address
        </label>
        <input
          id={`newsletter-${tone}`}
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="Your email address"
          className={cn(
            'h-12 min-w-0 flex-1 bg-transparent text-sm focus:outline-none',
            dark ? 'placeholder:text-ivory/40' : 'placeholder:text-subtle',
          )}
          aria-invalid={error ? true : undefined}
        />
        <button
          type="submit"
          disabled={busy}
          className="group flex items-center gap-2 text-sm font-medium disabled:opacity-50"
          aria-label="Subscribe"
        >
          Subscribe{' '}
          <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
        </button>
      </div>
      {error && (
        <p className={cn('mt-2 text-xs', dark ? 'text-mint' : 'text-danger')}>{error}</p>
      )}
      <p className={cn('mt-3 text-xs', dark ? 'text-ivory/50' : 'text-muted')}>
        By subscribing you agree to our{' '}
        <Link href="/privacy" className="underline">
          Privacy Policy
        </Link>
        . Unsubscribe anytime.
      </p>
    </form>
  );
}

export function Footer({ config, categories }: { config: PublicConfig; categories: Category[] }) {
  const shop = {
    title: 'Categories',
    links: [
      { label: 'Shop all', href: '/products' },
      ...categories
        .filter((category) => category.productCount > 0)
        .map((category) => ({ label: category.name, href: `/category/${category.slug}` })),
    ],
  };
  const columns = [shop, ...staticColumns];
  return (
    <footer className="bg-forest-dark text-ivory mt-auto">
      <Container className="pt-16 pb-10 md:pt-20">
        <div className="grid gap-12 lg:grid-cols-[1.2fr_2fr]">
          <div className="max-w-sm">
            <Logo tone="light" />
            <p className="text-ivory/75 mt-5 text-sm leading-6">
              Home cleaning and hygiene essentials for floors, bathrooms, kitchens and laundry.
            </p>
            <p className="mt-8 text-sm font-medium">Get product news and offers</p>
            <div className="mt-2">
              <NewsletterForm />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-10 sm:grid-cols-4">
            {columns.map((column) => (
              <div key={column.title}>
                <p className="text-mint mb-4 text-sm font-medium">{column.title}</p>
                <ul className="space-y-2.5 text-sm">
                  {column.links.map((link) => (
                    <li key={link.href}>
                      <Link href={link.href} className="text-ivory/75 hover:text-ivory transition-colors">
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <div>
              <p className="text-mint mb-4 text-sm font-medium">Contact</p>
              <address className="text-ivory/75 space-y-3 text-sm not-italic">
                {config.address && <p className="whitespace-pre-line">{config.address}</p>}
                {config.supportPhone && (
                  <p>
                    <a href={`tel:${config.supportPhone.replace(/[^+\d]/g, '')}`} className="hover:text-ivory">
                      {config.supportPhone}
                    </a>
                  </p>
                )}
                <p>
                  <a href={`mailto:${config.supportEmail}`} className="hover:text-ivory break-all">
                    {config.supportEmail}
                  </a>
                </p>
              </address>
            </div>
          </div>
        </div>

        {config.social.length > 0 && (
          <ul className="border-ivory/15 mt-12 flex flex-wrap gap-x-6 gap-y-2 border-t pt-8 text-sm" aria-label="Follow us">
            {config.social.map((url) => (
              <li key={url}>
                <a href={url} target="_blank" rel="noopener noreferrer" className="text-ivory/75 hover:text-ivory transition-colors">
                  {socialName(url)}
                </a>
              </li>
            ))}
          </ul>
        )}

        <div className="border-ivory/15 text-ivory/60 mt-10 flex flex-col gap-4 border-t pt-8 text-xs sm:flex-row sm:justify-between">
          <p>
            © {config.legalName || config.storeName}. All prices include GST.
          </p>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <Link href="/privacy" className="hover:text-ivory">
              Privacy policy
            </Link>
            <Link href="/terms" className="hover:text-ivory">
              Terms & conditions
            </Link>
            <Link href="/returns" className="hover:text-ivory">
              Returns
            </Link>
          </div>
        </div>
      </Container>
    </footer>
  );
}
