import type { Metadata, Viewport } from 'next';
import { Fraunces, Geist, Geist_Mono } from 'next/font/google';
import { Analytics } from '@/components/layout/analytics';
import { CartDrawer } from '@/components/layout/cart-drawer';
import { Footer } from '@/components/layout/footer';
import { AnnouncementBar, Header } from '@/components/layout/header';
import { SearchOverlay } from '@/components/layout/search-overlay';
import { Container } from '@/components/ui/primitives';
import { StoreHydrator, Toaster } from '@/components/ui/interactive';
import { env } from '@/env';
import {
  getAnnouncements,
  getCategories,
  getOrganizationStructuredData,
  getPublicConfig,
  getPublicIntegrations,
} from '@/lib/api/catalog';
import { jsonLd } from '@/lib/json-ld';
import { buildNavigation } from '@/lib/navigation';
import './globals.css';

const geistSans = Geist({ variable: '--font-geist-sans', subsets: ['latin'] });
const geistMono = Geist_Mono({ variable: '--font-geist-mono', subsets: ['latin'] });
const fraunces = Fraunces({
  variable: '--font-fraunces',
  subsets: ['latin'],
  style: ['normal', 'italic'],
  axes: ['opsz', 'SOFT'],
});

export async function generateMetadata(): Promise<Metadata> {
  const [config, integrations] = await Promise.all([getPublicConfig(), getPublicIntegrations()]);
  const verification = integrations['search-console']?.verificationToken;
  return {
    metadataBase: new URL(env.NEXT_PUBLIC_STOREFRONT_URL),
    title: { default: config.seo.defaultTitle, template: config.seo.titleTemplate },
    description: config.seo.defaultDescription,
    openGraph: {
      siteName: config.storeName,
      type: 'website',
      locale: 'en_IN',
      images: config.seo.defaultOgImage ? [{ url: config.seo.defaultOgImage }] : undefined,
    },
    robots: config.seo.allowIndexing ? undefined : { index: false, follow: false },
    verification: verification ? { google: verification } : undefined,
  };
}

export const viewport: Viewport = {
  themeColor: '#f6f3ee',
};

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  const [config, categories, announcements, organization, integrations] = await Promise.all([
    getPublicConfig(),
    getCategories(),
    getAnnouncements(),
    getOrganizationStructuredData(),
    getPublicIntegrations(),
  ]);

  return (
    <html
      lang="en-IN"
      className={`${geistSans.variable} ${geistMono.variable} ${fraunces.variable} h-full`}
    >
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="bg-ink text-ivory sr-only z-[100] px-4 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          Skip to content
        </a>
        {organization && (
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(organization) }} />
        )}
        {config.maintenance.enabled ? (
          <main id="main" className="flex flex-1 items-center">
            <Container className="max-w-xl py-24 text-center">
              <p className="font-display text-5xl tracking-[0.2em] uppercase">{config.storeName}</p>
              <p className="text-muted mt-8 text-[15px] leading-7">{config.maintenance.message}</p>
            </Container>
          </main>
        ) : (
          <>
            <StoreHydrator />
            <AnnouncementBar items={announcements} />
            <Header navigation={buildNavigation(categories)} />
            <main id="main" className="flex-1">
              {children}
            </main>
            <Footer config={config} categories={categories} />
            <CartDrawer config={config} />
            <SearchOverlay categories={categories} />
            <Toaster />
          </>
        )}
        <Analytics integrations={integrations} />
      </body>
    </html>
  );
}
