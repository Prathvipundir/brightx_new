import { absoluteUrl, breadcrumbJsonLd, normalisePath, productJsonLd, robotsTxt, sitemapXml, xmlEscape } from './structured-data.js';

const site = 'https://shop.example.in/';

describe('structured data', () => {
  it('builds absolute URLs without double slashes and keeps absolute ones', () => {
    expect(absoluteUrl(site, '/products/a')).toBe('https://shop.example.in/products/a');
    expect(absoluteUrl(site, 'https://cdn.example.in/x.jpg')).toBe('https://cdn.example.in/x.jpg');
  });

  it('emits breadcrumbs in order', () => {
    const ld = breadcrumbJsonLd(site, [{ name: 'Home', path: '/' }, { name: 'Shirts', path: '/c/shirts' }]);
    expect(ld.itemListElement.map((i) => i.position)).toEqual([1, 2]);
    expect(ld.itemListElement[1]!.item).toBe('https://shop.example.in/c/shirts');
  });

  it('uses AggregateOffer for multiple variants and prices in rupees', () => {
    const base = { siteUrl: site, slug: 'tee', name: 'Tee', description: 'Soft', brand: 'NOVA', sku: 'T1', images: ['/t.jpg'], ratingAvg: 4.26, reviewCount: 3, sellerName: 'NOVA' };
    const many = productJsonLd({ ...base, variants: [{ sku: 'a', price: 99_900, available: false }, { sku: 'b', price: 129_900, available: true }] });
    expect(many.offers).toMatchObject({ '@type': 'AggregateOffer', lowPrice: '999.00', highPrice: '1299.00', availability: 'https://schema.org/InStock' });
    expect(many.aggregateRating).toMatchObject({ ratingValue: '4.3', reviewCount: 3 });
    const one = productJsonLd({ ...base, reviewCount: 0, variants: [{ sku: 'a', price: 99_900, available: false }] });
    expect(one.offers).toMatchObject({ '@type': 'Offer', price: '999.00', availability: 'https://schema.org/OutOfStock' });
    expect('aggregateRating' in one).toBe(false);
  });

  it('escapes XML and builds sitemaps and robots.txt', () => {
    expect(xmlEscape(`a&b<c>"d'`)).toBe('a&amp;b&lt;c&gt;&quot;d&apos;');
    const xml = sitemapXml([{ loc: 'https://shop.example.in/?a=1&b=2', priority: 1 }]);
    expect(xml).toContain('<loc>https://shop.example.in/?a=1&amp;b=2</loc>');
    expect(xml).toContain('<priority>1.0</priority>');
    expect(robotsTxt({ siteUrl: site, allowIndexing: false, disallow: [] })).toBe('User-agent: *\nDisallow: /\n');
    const robots = robotsTxt({ siteUrl: site, allowIndexing: true, disallow: ['/account'] });
    expect(robots).toContain('Disallow: /account');
    expect(robots).toContain('Sitemap: https://shop.example.in/sitemap.xml');
  });

  it('normalises redirect paths', () => {
    expect(normalisePath('old-page/?utm=1')).toBe('/old-page');
    expect(normalisePath('/')).toBe('/');
  });
});
