/**
 * schema.org JSON-LD builders (pure, unit-tested). Prices arrive in paise and
 * are emitted in rupees as schema.org expects.
 */

export const absoluteUrl = (siteUrl: string, path: string) =>
  path.startsWith('http://') || path.startsWith('https://') ? path : `${siteUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;

const rupees = (paise: number) => (paise / 100).toFixed(2);

export interface OrganizationInput {
  siteUrl: string;
  name: string;
  logo?: string;
  sameAs?: string[];
  supportEmail?: string;
  supportPhone?: string;
}

export function organizationJsonLd(input: OrganizationInput) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: input.name,
    url: input.siteUrl,
    ...(input.logo ? { logo: absoluteUrl(input.siteUrl, input.logo) } : {}),
    ...(input.sameAs?.length ? { sameAs: input.sameAs } : {}),
    ...(input.supportEmail || input.supportPhone
      ? {
          contactPoint: {
            '@type': 'ContactPoint',
            contactType: 'customer service',
            areaServed: 'IN',
            ...(input.supportEmail ? { email: input.supportEmail } : {}),
            ...(input.supportPhone ? { telephone: input.supportPhone } : {}),
          },
        }
      : {}),
  };
}

export function websiteJsonLd(siteUrl: string, name: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name,
    url: siteUrl,
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${absoluteUrl(siteUrl, '/search')}?q={search_term_string}` },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function breadcrumbJsonLd(siteUrl: string, crumbs: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: crumb.name,
      item: absoluteUrl(siteUrl, crumb.path),
    })),
  };
}

export interface ProductJsonLdInput {
  siteUrl: string;
  slug: string;
  name: string;
  description: string;
  brand: string;
  sku: string;
  images: string[];
  ratingAvg: number;
  reviewCount: number;
  variants: { sku: string; price: number; available: boolean; colour?: string | null; size?: string | null }[];
  sellerName: string;
}

export function productJsonLd(input: ProductJsonLdInput) {
  const url = absoluteUrl(input.siteUrl, `/products/${input.slug}`);
  const prices = input.variants.map((v) => v.price);
  const inStock = input.variants.some((v) => v.available);
  const offers =
    input.variants.length > 1
      ? {
          '@type': 'AggregateOffer',
          priceCurrency: 'INR',
          lowPrice: rupees(Math.min(...prices)),
          highPrice: rupees(Math.max(...prices)),
          offerCount: input.variants.length,
          availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          url,
        }
      : {
          '@type': 'Offer',
          priceCurrency: 'INR',
          price: rupees(prices[0] ?? 0),
          availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          itemCondition: 'https://schema.org/NewCondition',
          seller: { '@type': 'Organization', name: input.sellerName },
          url,
        };
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: input.name,
    description: input.description.slice(0, 5000),
    sku: input.sku,
    brand: { '@type': 'Brand', name: input.brand },
    image: input.images.map((image) => absoluteUrl(input.siteUrl, image)),
    url,
    offers,
    ...(input.reviewCount > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: input.ratingAvg.toFixed(1),
            reviewCount: input.reviewCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };
}

/** Escapes a value for safe XML text content. */
export const xmlEscape = (value: string) =>
  value.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);

export function sitemapXml(entries: { loc: string; lastmod?: Date; changefreq?: string; priority?: number }[]): string {
  const urls = entries
    .map(
      (e) =>
        `  <url><loc>${xmlEscape(e.loc)}</loc>${e.lastmod ? `<lastmod>${e.lastmod.toISOString()}</lastmod>` : ''}${
          e.changefreq ? `<changefreq>${e.changefreq}</changefreq>` : ''
        }${e.priority !== undefined ? `<priority>${e.priority.toFixed(1)}</priority>` : ''}</url>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function robotsTxt(input: { siteUrl: string; allowIndexing: boolean; disallow: string[] }): string {
  if (!input.allowIndexing) return 'User-agent: *\nDisallow: /\n';
  return [
    'User-agent: *',
    'Allow: /',
    ...input.disallow.map((path) => `Disallow: ${path}`),
    '',
    `Sitemap: ${absoluteUrl(input.siteUrl, '/sitemap.xml')}`,
    '',
  ].join('\n');
}

/** Normalises a site path for redirect matching: leading slash, no trailing slash, no query. */
export function normalisePath(path: string): string {
  const clean = path.split(/[?#]/)[0]!.trim();
  const withSlash = clean.startsWith('/') ? clean : `/${clean}`;
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, '') : withSlash;
}
