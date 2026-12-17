import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ArrowRight, Flower2, RotateCcw, ShieldCheck, Sparkles, Truck, Wallet } from 'lucide-react';
import { Testimonials } from '@/components/home/home-client';
import { NewsletterForm } from '@/components/layout/footer';
import { ProductGrid } from '@/components/product/product-rail';
import { ButtonLink } from '@/components/ui/button';
import { Reveal } from '@/components/ui/interactive';
import { Container, Eyebrow, Price, SectionHeading } from '@/components/ui/primitives';
import {
  type CmsSection,
  getCategories,
  getFeaturedReviews,
  getHomePage,
  getProduct,
  getProducts,
  getPublicConfig,
} from '@/lib/api/catalog';
import { pageMetadata } from '@/lib/seo';
import type { Category, PublicConfig } from '@/lib/types';
import { formatINR } from '@/lib/utils';

export async function generateMetadata() {
  const home = await getHomePage();
  return pageMetadata('/', {
    title: { absolute: home?.seoTitle ?? 'BrightX: home cleaning and hygiene essentials' },
    description: home?.seoDescription ?? undefined,
  });
}

type Link_ = { label: string; href: string };
const text = (value: unknown) => (typeof value === 'string' ? value : '');
const link = (value: unknown): Link_ | null =>
  value && typeof value === 'object' && 'href' in value && 'label' in value ? (value as Link_) : null;

/** Replaces {tokens} in CMS copy with live store settings, so copy never drifts from the rules. */
function fill(value: string, config: PublicConfig) {
  const tokens: Record<string, string> = {
    returnWindowDays: String(config.returnWindowDays),
    freeShippingThreshold: formatINR(config.freeShippingThreshold),
    storeName: config.storeName,
  };
  return value.replace(/\{(\w+)\}/g, (match, key: string) => tokens[key] ?? match);
}

export default async function HomePage() {
  const [home, config, categories] = await Promise.all([getHomePage(), getPublicConfig(), getCategories()]);
  const sections = (home?.sections ?? []).filter((section) => section.visible !== false);
  const rendered = await Promise.all(sections.map((section) => renderSection(section, config, categories)));
  return <>{rendered}</>;
}

async function renderSection(section: CmsSection, config: PublicConfig, categories: Category[]): Promise<ReactNode> {
  const s = section.settings;
  const t = (key: string) => fill(text(s[key]), config);
  switch (section.type) {
    case 'hero':
      return <Hero key={section.id} settings={s} t={t} />;
    case 'categories':
      return <Categories key={section.id} t={t} categories={categories.filter((category) => category.productCount > 0)} />;
    case 'product-rail': {
      const page = await getProducts({ tag: text(s.tag) || undefined, pageSize: Number(s.limit) || 8, sort: 'popular' });
      if (!page.items.length) return null;
      const more = link(s.link);
      return (
        <section key={section.id} className="py-14 md:py-20">
          <Container>
            <SectionHeading
              eyebrow={t('eyebrow')}
              title={t('title')}
              description={t('description') || undefined}
              action={more && <ButtonLink href={more.href} variant="secondary">{more.label} <ArrowRight className="size-4" /></ButtonLink>}
            />
            <ProductGrid products={page.items} />
          </Container>
        </section>
      );
    }
    case 'story':
      return <Story key={section.id} settings={s} t={t} config={config} />;
    case 'benefits':
      return <Benefits key={section.id} settings={s} t={t} config={config} />;
    case 'collections':
      return <Collections key={section.id} settings={s} t={t} config={config} />;
    case 'testimonials': {
      const reviews = await getFeaturedReviews().catch(() => []);
      if (!reviews.length) return null; // Only genuine reviews: hide the section until some are featured.
      return (
        <section key={section.id} className="py-14 md:py-20">
          <Container>
            <SectionHeading align="center" eyebrow={t('eyebrow')} title={t('title')} />
            <Testimonials reviews={reviews} />
          </Container>
        </section>
      );
    }
    case 'newsletter':
      return (
        <section key={section.id} className="py-14 md:py-20">
          <Container>
            <div className="bg-mint-soft grid gap-8 rounded-[var(--radius-card)] p-8 md:grid-cols-2 md:items-center md:p-14">
              <div>
                <Eyebrow className="text-forest!">{t('eyebrow')}</Eyebrow>
                <h2 className="font-display text-display-sm mt-3">{t('title')}</h2>
                <p className="text-muted mt-3 text-sm leading-6">{t('body')}</p>
              </div>
              <NewsletterForm tone="light" source="home" />
            </div>
          </Container>
        </section>
      );
    default:
      return null;
  }
}

/* -------------------------------------------------------------------------- */

async function Hero({ settings: s, t }: { settings: Record<string, unknown>; t: (key: string) => string }) {
  const product = text(s.productSlug) ? await getProduct(text(s.productSlug)) : null;
  const primary = link(s.primary);
  const secondary = link(s.secondary);
  return (
    <section className="bg-mint-soft/50 overflow-hidden">
      <Container className="grid items-center gap-10 py-10 md:py-14 lg:grid-cols-2 lg:gap-14 lg:py-20">
        <div className="max-lg:text-center">
          <Eyebrow className="animate-fade-up text-forest!">{t('eyebrow')}</Eyebrow>
          <h1 className="animate-fade-up font-display text-display-xl mt-5 [animation-delay:100ms]">
            {t('title')} <em className="text-forest font-normal">{t('emphasis')}</em>
          </h1>
          <p className="animate-fade-up text-muted mt-6 max-w-md text-base leading-7 [animation-delay:200ms] max-lg:mx-auto">{t('body')}</p>
          <div className="animate-fade-up mt-8 flex flex-wrap gap-3 [animation-delay:300ms] max-lg:justify-center">
            {primary && (
              <ButtonLink href={primary.href} size="lg">
                {primary.label}
              </ButtonLink>
            )}
            {secondary && (
              <ButtonLink href={secondary.href} size="lg" variant="secondary">
                {secondary.label}
              </ButtonLink>
            )}
          </div>
        </div>
        <div className="relative">
          <div className="shadow-lift relative aspect-[4/5] overflow-hidden rounded-[var(--radius-card)] sm:aspect-[5/4] lg:aspect-[4/5] xl:aspect-square">
            {text(s.image) && (
              <Image src={text(s.image)} alt={text(s.imageAlt)} fill priority sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" />
            )}
          </div>
          {product && (
            <Link
              href={`/products/${product.slug}`}
              className="bg-paper/95 shadow-soft hover:shadow-lift animate-fade-up absolute bottom-4 left-4 flex max-w-[280px] items-center gap-3 rounded-2xl p-3 pr-5 backdrop-blur transition-shadow [animation-delay:400ms] sm:bottom-6 sm:left-6"
            >
              <span className="bg-mint-soft relative size-16 shrink-0 rounded-xl">
                {product.images[0] && <Image src={product.images[0]} alt="" fill sizes="64px" className="object-contain p-1.5" />}
              </span>
              <span className="min-w-0">
                <span className="line-clamp-2 text-sm font-medium">{product.name}</span>
                <Price price={product.price} mrp={product.mrp} size="sm" className="mt-1" />
              </span>
            </Link>
          )}
        </div>
      </Container>
    </section>
  );
}

function Categories({ t, categories }: { t: (key: string) => string; categories: Category[] }) {
  if (!categories.length) return null;
  return (
    <section className="py-14 md:py-20">
      <Container>
        <SectionHeading align="center" eyebrow={t('eyebrow')} title={t('title')} description={t('description') || undefined} />
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {categories.map((category, index) => (
            <Reveal as="li" key={category.slug} delay={index * 60}>
              <Link href={`/category/${category.slug}`} className="group block text-center">
                <div className="bg-paper ring-line group-hover:ring-forest group-hover:shadow-soft relative aspect-square overflow-hidden rounded-[var(--radius-card)] ring-1 transition-all duration-300">
                  <div className="bg-mint-soft/60 absolute inset-3 rounded-[var(--radius-image)]" />
                  {category.image && (
                    <Image
                      src={category.image}
                      alt=""
                      fill
                      sizes="(min-width: 1024px) 16vw, (min-width: 640px) 30vw, 45vw"
                      className="object-contain p-5 transition-transform duration-500 group-hover:scale-105"
                    />
                  )}
                </div>
                <p className="group-hover:text-forest mt-3 font-medium">{category.name}</p>
                <p className="text-muted text-xs">{category.tagline}</p>
              </Link>
            </Reveal>
          ))}
        </ul>
      </Container>
    </section>
  );
}

function Story({ settings: s, t, config }: { settings: Record<string, unknown>; t: (key: string) => string; config: PublicConfig }) {
  const paragraphs = Array.isArray(s.paragraphs) ? s.paragraphs.map((p) => fill(text(p), config)) : [];
  const primary = link(s.primary);
  return (
    <section className="py-14 md:py-20">
      <Container className="grid items-center gap-10 md:grid-cols-2 md:gap-16">
        <Reveal className="relative aspect-[4/5] overflow-hidden rounded-[var(--radius-card)] md:order-2">
          {text(s.image) && <Image src={text(s.image)} alt={text(s.imageAlt)} fill sizes="(min-width: 768px) 50vw, 100vw" className="object-cover" />}
        </Reveal>
        <div>
          <Eyebrow className="text-forest!">{t('eyebrow')}</Eyebrow>
          <h2 className="font-display text-display-md mt-4">{t('title')}</h2>
          <div className="text-muted mt-6 space-y-4 text-[15px] leading-7">
            {paragraphs.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>
          {primary && (
            <ButtonLink href={primary.href} variant="secondary" className="mt-8">
              {primary.label}
            </ButtonLink>
          )}
        </div>
      </Container>
    </section>
  );
}

const ICONS = { flower: Flower2, wallet: Wallet, shield: ShieldCheck, rotate: RotateCcw, truck: Truck, sparkles: Sparkles };

function Benefits({ settings: s, t, config }: { settings: Record<string, unknown>; t: (key: string) => string; config: PublicConfig }) {
  const items = Array.isArray(s.items) ? (s.items as { icon?: string; title?: string; body?: string }[]) : [];
  return (
    <section className="bg-forest text-ivory py-14 md:py-20">
      <Container>
        <div className="mb-10 text-center md:mb-14">
          <Eyebrow className="text-mint!">{t('eyebrow')}</Eyebrow>
          <h2 className="font-display text-display-md mt-4">{t('title')}</h2>
        </div>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item, index) => {
            const Icon = ICONS[item.icon as keyof typeof ICONS] ?? Sparkles;
            return (
              <Reveal as="li" key={item.title ?? index} delay={index * 80} className="bg-ivory/5 ring-ivory/10 rounded-[var(--radius-card)] p-6 ring-1">
                <span className="bg-mint text-forest-dark grid size-11 place-items-center rounded-full">
                  <Icon className="size-5" strokeWidth={1.75} />
                </span>
                <p className="mt-5 font-medium">{fill(item.title ?? '', config)}</p>
                <p className="text-ivory/75 mt-2 text-sm leading-6">{fill(item.body ?? '', config)}</p>
              </Reveal>
            );
          })}
        </ul>
      </Container>
    </section>
  );
}

function Collections({ settings: s, t, config }: { settings: Record<string, unknown>; t: (key: string) => string; config: PublicConfig }) {
  const items = Array.isArray(s.items)
    ? (s.items as { eyebrow?: string; title?: string; description?: string; image?: string; href?: string }[]).filter((item) => item.href)
    : [];
  if (!items.length) return null;
  return (
    <section className="py-14 md:py-20">
      <Container>
        <SectionHeading eyebrow={t('eyebrow')} title={t('title')} />
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item, index) => (
            <Reveal as="li" key={item.href} delay={index * 80}>
              <Link href={item.href!} className="group bg-paper ring-line hover:shadow-soft block overflow-hidden rounded-[var(--radius-card)] ring-1 transition-shadow">
                <div className="bg-mint-soft relative aspect-[4/3] overflow-hidden">
                  {item.image && (
                    <Image
                      src={item.image}
                      alt=""
                      fill
                      sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
                      className={
                        item.image.includes('brightxstain.com')
                          ? 'object-contain p-4 transition-transform duration-500 group-hover:scale-105'
                          : 'object-cover transition-transform duration-500 group-hover:scale-105'
                      }
                    />
                  )}
                </div>
                <div className="p-5">
                  <p className="text-forest text-xs font-medium">{fill(item.eyebrow ?? '', config)}</p>
                  <p className="mt-1 font-medium">{fill(item.title ?? '', config)}</p>
                  <p className="text-muted mt-1 text-sm leading-6">{fill(item.description ?? '', config)}</p>
                  <span className="text-forest mt-3 inline-flex items-center gap-1 text-sm font-medium">
                    Shop now <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
                  </span>
                </div>
              </Link>
            </Reveal>
          ))}
        </ul>
      </Container>
    </section>
  );
}
