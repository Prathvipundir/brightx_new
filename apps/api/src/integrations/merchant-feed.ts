import { xmlEscape } from '../content/seo/structured-data.js';

export interface FeedVariant {
  sku: string;
  productSku: string;
  title: string;
  description: string;
  link: string;
  images: string[];
  /** Paise. */
  price: number;
  listPrice: number;
  available: boolean;
  brand: string;
  colour?: string | null;
  size?: string | null;
  category: string;
}

/** Required-attribute problems for one feed item (pure). */
export function feedIssues(item: FeedVariant): string[] {
  const issues: string[] = [];
  if (!item.title.trim()) issues.push('missing title');
  if (item.title.length > 150) issues.push('title longer than 150 characters');
  if (!item.description.trim()) issues.push('missing description');
  if (!item.images.length) issues.push('missing image');
  if (item.price <= 0) issues.push('missing price');
  if (!item.brand.trim()) issues.push('missing brand');
  return issues;
}

const money = (paise: number) => `${(paise / 100).toFixed(2)} INR`;

/** Google Merchant Center RSS 2.0 feed (pure). Sale price is emitted when the list price is higher. */
export function merchantFeedXml(input: { title: string; link: string; items: FeedVariant[] }): string {
  const items = input.items
    .filter((item) => feedIssues(item).length === 0)
    .map((item) => {
      const onSale = item.listPrice > item.price;
      return [
        '<item>',
        `<g:id>${xmlEscape(item.sku)}</g:id>`,
        `<g:item_group_id>${xmlEscape(item.productSku)}</g:item_group_id>`,
        `<g:title>${xmlEscape(item.title)}</g:title>`,
        `<g:description>${xmlEscape(item.description.slice(0, 5000))}</g:description>`,
        `<g:link>${xmlEscape(item.link)}</g:link>`,
        `<g:image_link>${xmlEscape(item.images[0]!)}</g:image_link>`,
        ...item.images.slice(1, 11).map((src) => `<g:additional_image_link>${xmlEscape(src)}</g:additional_image_link>`),
        `<g:availability>${item.available ? 'in_stock' : 'out_of_stock'}</g:availability>`,
        `<g:price>${money(onSale ? item.listPrice : item.price)}</g:price>`,
        ...(onSale ? [`<g:sale_price>${money(item.price)}</g:sale_price>`] : []),
        `<g:brand>${xmlEscape(item.brand)}</g:brand>`,
        '<g:condition>new</g:condition>',
        '<g:identifier_exists>no</g:identifier_exists>',
        ...(item.colour ? [`<g:color>${xmlEscape(item.colour)}</g:color>`] : []),
        ...(item.size ? [`<g:size>${xmlEscape(item.size)}</g:size>`] : []),
        ...(item.category ? [`<g:google_product_category>${xmlEscape(item.category)}</g:google_product_category>`] : []),
        '</item>',
      ].join('');
    });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>${xmlEscape(input.title)}</title><link>${xmlEscape(input.link)}</link>\n${items.join('\n')}\n</channel></rss>\n`;
}
