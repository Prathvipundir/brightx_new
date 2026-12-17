/**
 * Development seed: reference data (roles, GST slabs, warehouses, carriers,
 * loyalty tiers, templates), the BrightX catalogue, a staff admin and a sample
 * customer. Safe to re-run: every record is upserted by a natural key.
 *
 *   npm run db:seed
 *
 * Credentials (override with env vars):
 *   SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD     default admin@brightxstain.local / Admin@12345
 *   SEED_CUSTOMER_PASSWORD                     default nova2026 (ananya.kapoor@example.com)
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import { createPrismaClient } from '../src/client.js';
import { hashPassword } from '../src/password.js';
import { MODULE_PERMISSIONS, PERMISSION_ACTIONS } from '../src/permissions.js';
import type { Prisma } from '../src/generated/prisma/client.js';

loadEnv({ path: path.resolve(import.meta.dirname, '../../../.env'), quiet: true });

const databaseUrl = process.env['DATABASE_URL'];
if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set. Copy .env.example to .env at the repository root.');
}
if (process.env['NODE_ENV'] === 'production' && !process.env['SEED_ADMIN_PASSWORD']) {
  throw new Error('Refusing to seed production without SEED_ADMIN_PASSWORD.');
}

const prisma = createPrismaClient(databaseUrl);

/* ------------------------------------------------------------------------ */
/* Seed data files: the BrightX catalogue as published on brightxstain.com   */
/* ------------------------------------------------------------------------ */

interface SeedCategory {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  image: string;
  subcategories: string[];
}
interface SeedBrand {
  slug: string;
  name: string;
  origin: string;
  founded: number | null;
  tagline: string;
  story: string;
  image: string;
}
interface SeedProduct {
  id: string;
  slug: string;
  name: string;
  brand: string;
  category: string;
  subcategory: string;
  price: number;
  mrp: number;
  images: string[];
  badges: string[];
  colours: { name: string; hex: string }[];
  sizes: string[];
  unavailableSizes: string[];
  sizeLabel: string;
  stock: number;
  description: string;
  highlights: string[];
  specs: { label: string; value: string }[];
  tags: string[];
  createdAt: string;
}
interface SeedReview {
  author: string;
  location: string;
  rating: number;
  title: string;
  body: string;
  date: string;
  verified: boolean;
  helpful: number;
  variant?: string;
}

const dataDir = path.resolve(import.meta.dirname, 'seed-data');
const catalog = JSON.parse(readFileSync(path.join(dataDir, 'catalog.json'), 'utf8')) as {
  categories: SeedCategory[];
  brands: SeedBrand[];
  products: SeedProduct[];
};
const content = JSON.parse(readFileSync(path.join(dataDir, 'content.json'), 'utf8')) as {
  reviews: Record<string, SeedReview[]>;
  faqGroups: unknown;
  announcements: string[];
  returnReasons: string[];
  rewardsCatalogue: unknown;
  demoAddresses: {
    label: string;
    name: string;
    phone: string;
    line1: string;
    line2?: string;
    city: string;
    state: string;
    pincode: string;
    isDefault: boolean;
  }[];
};

const rupees = (value: number) => Math.round(value * 100);
const upperSnake = (value: string) => value.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '-');

/* ------------------------------------------------------------------------ */
/* Access control                                                            */
/* ------------------------------------------------------------------------ */

const ALL = Object.fromEntries(MODULE_PERMISSIONS.map((m) => [m, [...PERMISSION_ACTIONS]]));
const grant = (modules: string[], actions: string[] = [...PERMISSION_ACTIONS]) =>
  Object.fromEntries(modules.map((m) => [m, actions]));

const ROLES = [
  { name: 'Super admin', description: 'Full access to every module.', permissions: ALL, isSystem: true },
  {
    name: 'Store manager',
    description: 'Runs day-to-day operations. Cannot manage staff or roles.',
    permissions: {
      ...grant(MODULE_PERMISSIONS.filter((m) => !['users', 'roles', 'integrations'].includes(m))),
      ...grant(['users', 'roles', 'integrations'], ['view']),
    },
  },
  {
    name: 'Catalog manager',
    description: 'Products, pricing, categories, brands and content.',
    permissions: {
      ...grant(['products', 'categories', 'brands', 'attributes', 'pricing', 'gst', 'cms', 'seo']),
      ...grant(['dashboard', 'inventory', 'reviews', 'reports'], ['view']),
    },
  },
  {
    name: 'Fulfilment',
    description: 'Picks, packs and ships orders; manages stock.',
    permissions: {
      ...grant(['inventory', 'shipments'], ['view', 'create', 'edit']),
      ...grant(['orders', 'returns'], ['view', 'edit']),
      ...grant(['dashboard', 'products', 'warehouses'], ['view']),
    },
  },
  {
    name: 'Customer support',
    description: 'Helps customers with orders, returns and refunds.',
    permissions: {
      ...grant(['customers', 'orders', 'returns', 'reviews'], ['view', 'create', 'edit']),
      ...grant(['refunds', 'loyalty'], ['view', 'create']),
      ...grant(['dashboard', 'products', 'payments', 'shipments', 'coupons'], ['view']),
    },
  },
  {
    name: 'Finance',
    description: 'Payments, refunds, GST and reports.',
    permissions: {
      ...grant(['payments', 'refunds', 'reports', 'gst']),
      ...grant(['dashboard', 'orders', 'customers', 'audit-logs'], ['view']),
    },
  },
];

/* ------------------------------------------------------------------------ */
/* Reference data                                                            */
/* ------------------------------------------------------------------------ */

const GST_RATES = [
  { name: 'GST 0%', rateBps: 0, description: 'Exempt goods.' },
  { name: 'GST 3%', rateBps: 300, description: 'Jewellery and precious metals.' },
  { name: 'GST 5%', rateBps: 500, description: 'Apparel and footwear up to ₹2,500 per piece.' },
  { name: 'GST 18%', rateBps: 1800, description: 'Standard rate.', isDefault: true },
  { name: 'GST 40%', rateBps: 4000, description: 'Luxury and demerit goods.' },
];

/** HSN codes by category (verify with your tax adviser; editable per product in the admin). */
const HSN_BY_CATEGORY: Record<string, string> = {
  'floor-cleaner': '3402',
  'toilet-cleaner': '3402',
  'dish-wash': '3402',
  'liquid-detergents': '3402',
  'surface-cleaner': '3402',
  'hand-wash': '3401',
  phenyl: '3808',
};

/** Household cleaning preparations are in the 18% slab. */
function gstRateFor(): string {
  return 'GST 18%';
}

const WAREHOUSES = [
  {
    code: 'BOM-01',
    name: 'Fulfilment centre, Bhiwandi',
    type: 'FULFILMENT' as const,
    addressLine: 'Building C4, Rajlaxmi Logistics Park',
    city: 'Bhiwandi',
    state: 'Maharashtra',
    pincode: '421302',
    managerName: 'Rohit Deshmukh',
    phone: '+91 22 4000 1100',
    capacity: 50000,
    isDefault: true,
    priority: 10,
  },
  {
    code: 'BLR-01',
    name: 'Fulfilment centre, Hoskote',
    type: 'FULFILMENT' as const,
    addressLine: 'Plot 22, KIADB Industrial Area',
    city: 'Hoskote',
    state: 'Karnataka',
    pincode: '562114',
    managerName: 'Lakshmi Narayan',
    phone: '+91 80 4000 2200',
    capacity: 30000,
    isDefault: false,
    priority: 20,
  },
  {
    code: 'DEL-RT',
    name: 'Returns centre, Gurugram',
    type: 'RETURNS' as const,
    addressLine: 'Sector 37, Pace City II',
    city: 'Gurugram',
    state: 'Haryana',
    pincode: '122004',
    managerName: 'Amanpreet Gill',
    phone: '+91 124 400 3300',
    capacity: 8000,
    isDefault: false,
    priority: 90,
  },
];

const CARRIERS = [
  {
    // Booked through the Shiprocket integration; activate it after connecting Shiprocket.
    code: 'SHIPROCKET',
    name: 'Shiprocket',
    trackingUrl: 'https://shiprocket.co/tracking/{awb}',
    services: ['SURFACE', 'EXPRESS'],
    baseRate: rupees(55),
    ratePer500g: rupees(25),
    codFee: rupees(35),
    priority: 90,
    status: 'INACTIVE' as const,
  },
  {
    code: 'BLUEDART',
    name: 'Blue Dart',
    trackingUrl: 'https://www.bluedart.com/tracking?awb={awb}',
    services: ['SURFACE', 'EXPRESS'],
    baseRate: rupees(60),
    ratePer500g: rupees(28),
    codFee: rupees(35),
    priority: 10,
  },
  {
    code: 'DELHIVERY',
    name: 'Delhivery',
    trackingUrl: 'https://www.delhivery.com/track/package/{awb}',
    services: ['SURFACE', 'EXPRESS'],
    baseRate: rupees(45),
    ratePer500g: rupees(22),
    codFee: rupees(30),
    priority: 20,
  },
  {
    code: 'BXEXP',
    name: 'In-house express',
    trackingUrl: null,
    services: ['SAME_DAY', 'EXPRESS'],
    baseRate: rupees(120),
    ratePer500g: rupees(30),
    codFee: rupees(0),
    priority: 30,
    codSupported: false,
  },
];

const LOYALTY_TIERS = [
  {
    name: 'Ivory',
    minSpend: 0,
    pointsPer100: 5,
    // Only perks the loyalty rules actually deliver.
    perks: ['5 points per ₹100', 'Birthday bonus of 250 points'],
    sortOrder: 1,
  },
  {
    name: 'Gold',
    minSpend: rupees(25000),
    pointsPer100: 7,
    perks: ['7 points per ₹100', 'Birthday bonus of 250 points'],
    sortOrder: 2,
  },
  {
    name: 'Noir',
    minSpend: rupees(75000),
    pointsPer100: 10,
    perks: ['10 points per ₹100', 'Birthday bonus of 250 points'],
    sortOrder: 3,
  },
];

const LOYALTY_RULES = [
  { name: 'Points on every order', trigger: 'ORDER' as const, points: 0, description: 'Tier earn rate on delivered orders.' },
  { name: 'Welcome bonus', trigger: 'SIGNUP' as const, points: 250, description: 'Awarded when an account is created.' },
  { name: 'Review reward', trigger: 'REVIEW' as const, points: 50, description: 'Awarded when a review is approved.' },
  { name: 'Birthday bonus', trigger: 'BIRTHDAY' as const, points: 250, description: 'Awarded in the birthday month.' },
];

const TEMPLATES: { event: string; name: string; channel: 'EMAIL' | 'SMS' | 'WHATSAPP' | 'PUSH'; subject: string; body: string }[] = [
  {
    event: 'cart.abandoned',
    name: 'Abandoned cart reminder (email)',
    channel: 'EMAIL',
    subject: '{{name}}, your bag is waiting',
    body: 'Hi {{name}},\n\nYou left {{itemCount}} item(s) worth {{total}} in your bag. They are not reserved, so finish checking out before they sell out:\n{{cartUrl}}\n\n{{couponLine}}\n\n{{storeName}}',
  },
  {
    event: 'cart.abandoned',
    name: 'Abandoned cart reminder (WhatsApp)',
    channel: 'WHATSAPP',
    subject: '',
    body: 'Hi {{name}}, you left {{itemCount}} item(s) worth {{total}} in your {{storeName}} bag. {{couponLine}} {{cartUrl}}',
  },
  {
    event: 'cart.abandoned',
    name: 'Abandoned cart reminder (push)',
    channel: 'PUSH',
    subject: 'Your bag is waiting',
    body: '{{itemCount}} item(s) worth {{total}} are still in your bag. {{couponLine}}',
  },
  {
    event: 'order.shipped',
    name: 'Order shipped (push)',
    channel: 'PUSH',
    subject: 'Order {{orderNumber}} has shipped',
    body: 'On its way with {{carrier}}. Tap to track.',
  },
  {
    event: 'auth.welcome',
    name: 'Welcome email',
    channel: 'EMAIL',
    subject: 'Welcome to {{storeName}}, {{name}}',
    body: 'Hi {{name}},\n\nYour account is ready. We have added {{points}} welcome points to your rewards balance.\n\nHappy shopping,\n{{storeName}}',
  },
  {
    event: 'order.placed',
    name: 'Order confirmation',
    channel: 'EMAIL',
    subject: 'Order {{orderNumber}} confirmed',
    body: 'Hi {{name}},\n\nThanks for your order {{orderNumber}} of {{total}}. We will email you when it ships.\n\n{{storeName}}',
  },
  {
    event: 'order.placed',
    name: 'Order confirmation SMS',
    channel: 'SMS',
    subject: '',
    body: '{{storeName}}: order {{orderNumber}} for {{total}} is confirmed.',
  },
  {
    event: 'order.shipped',
    name: 'Order shipped',
    channel: 'EMAIL',
    subject: 'Order {{orderNumber}} is on its way',
    body: 'Hi {{name}},\n\nYour order {{orderNumber}} has shipped with {{carrier}} (AWB {{awb}}). Expected delivery: {{eta}}.\n\n{{storeName}}',
  },
  {
    event: 'order.delivered',
    name: 'Order delivered',
    channel: 'EMAIL',
    subject: 'Order {{orderNumber}} delivered',
    body: 'Hi {{name}},\n\nYour order {{orderNumber}} has been delivered. You earned {{points}} points.\n\n{{storeName}}',
  },
  {
    event: 'order.cancelled',
    name: 'Order cancelled',
    channel: 'EMAIL',
    subject: 'Order {{orderNumber}} cancelled',
    body: 'Hi {{name}},\n\nYour order {{orderNumber}} has been cancelled. {{refundNote}}\n\n{{storeName}}',
  },
  {
    event: 'return.updated',
    name: 'Return update',
    channel: 'EMAIL',
    subject: 'Return {{returnNumber}}: {{status}}',
    body: 'Hi {{name}},\n\nYour return {{returnNumber}} for order {{orderNumber}} is now {{status}}.\n\n{{storeName}}',
  },
  {
    event: 'refund.processed',
    name: 'Refund processed',
    channel: 'EMAIL',
    subject: 'Refund of {{amount}} processed',
    body: 'Hi {{name}},\n\nWe have refunded {{amount}} for order {{orderNumber}}. It can take 5-7 business days to appear.\n\n{{storeName}}',
  },
];

const COUPONS = [
  {
    code: 'WELCOME10',
    name: 'Welcome 10%',
    description: '10% off your order',
    type: 'PERCENT' as const,
    value: 1000,
    maxDiscount: rupees(100),
    perCustomerLimit: 1,
  },
  {
    code: 'SAVE50',
    name: '₹50 off ₹499+',
    description: '₹50 off orders above ₹499',
    type: 'FIXED' as const,
    value: rupees(50),
    minOrderAmount: rupees(499),
    perCustomerLimit: 3,
  },
  {
    code: 'FREESHIP',
    name: 'Free shipping',
    description: 'Free standard shipping on any order',
    type: 'FREE_SHIPPING' as const,
    value: 0,
    perCustomerLimit: 5,
  },
];

/* ------------------------------------------------------------------------ */
/* Seeders                                                                   */
/* ------------------------------------------------------------------------ */

async function seedAccessControl(): Promise<void> {
  for (const role of ROLES) {
    await prisma.role.upsert({
      where: { name: role.name },
      update: { description: role.description, permissions: role.permissions, isSystem: role.isSystem ?? false },
      create: { ...role, isSystem: role.isSystem ?? false },
    });
  }
  const superAdmin = await prisma.role.findUniqueOrThrow({ where: { name: 'Super admin' } });
  const email = (process.env['SEED_ADMIN_EMAIL'] ?? 'admin@brightxstain.local').toLowerCase();
  const password = process.env['SEED_ADMIN_PASSWORD'] ?? 'Admin@12345';
  await prisma.user.upsert({
    where: { email },
    update: {},
    create: {
      kind: 'STAFF',
      email,
      name: 'Store Admin',
      passwordHash: await hashPassword(password),
      roleId: superAdmin.id,
      department: 'Management',
    },
  });
}

async function seedReferenceData(): Promise<void> {
  for (const rate of GST_RATES) {
    await prisma.gstRate.upsert({
      where: { name: rate.name },
      update: { rateBps: rate.rateBps, description: rate.description },
      create: { ...rate, isDefault: rate.isDefault ?? false },
    });
  }
  for (const warehouse of WAREHOUSES) {
    await prisma.warehouse.upsert({ where: { code: warehouse.code }, update: {}, create: warehouse });
  }
  for (const carrier of CARRIERS) {
    await prisma.carrier.upsert({ where: { code: carrier.code }, update: {}, create: carrier });
  }
  for (const tier of LOYALTY_TIERS) {
    await prisma.loyaltyTier.upsert({ where: { name: tier.name }, update: tier, create: tier });
  }
  if ((await prisma.loyaltyRule.count()) === 0) {
    await prisma.loyaltyRule.createMany({ data: LOYALTY_RULES });
  }
  for (const template of TEMPLATES) {
    await prisma.notificationTemplate.upsert({
      where: { event_channel_locale: { event: template.event, channel: template.channel, locale: 'en-IN' } },
      update: {},
      create: template,
    });
  }
  for (const coupon of COUPONS) {
    await prisma.coupon.upsert({ where: { code: coupon.code }, update: {}, create: coupon });
  }

  const attributes = [
    { code: 'colour', name: 'Colour', type: 'SWATCH' as const, required: true },
    { code: 'size', name: 'Size', type: 'SELECT' as const },
    { code: 'material', name: 'Material', type: 'TEXT' as const, filterable: false },
  ];
  for (const attribute of attributes) {
    await prisma.attribute.upsert({ where: { code: attribute.code }, update: {}, create: attribute });
  }

  // Home page content, editable in the admin CMS (never overwritten here).
  const home = JSON.parse(readFileSync(path.join(dataDir, 'home.json'), 'utf8')) as { title: string; slug: string; seoTitle: string; seoDescription: string; sections: Prisma.InputJsonValue };
  await prisma.cmsPage.upsert({
    where: { slug: home.slug },
    update: {},
    create: { ...home, type: 'HOME', status: 'PUBLISHED', publishedAt: new Date(), authorName: 'BrightX' },
  });

  await prisma.cmsBlock.upsert({
    where: { key: 'announcements' },
    update: {},
    create: { key: 'announcements', title: 'Announcement bar', content: content.announcements },
  });
  await prisma.cmsBlock.upsert({
    where: { key: 'faq' },
    update: {},
    create: { key: 'faq', title: 'Frequently asked questions', content: content.faqGroups as Prisma.InputJsonValue },
  });
  await prisma.cmsBlock.upsert({
    where: { key: 'return-reasons' },
    update: {},
    create: { key: 'return-reasons', title: 'Return reasons', content: content.returnReasons },
  });
  // Older databases have an unstructured rewards list; upgrade it in place (staff edits to structured lists are kept).
  const rewards = await prisma.cmsBlock.findUnique({ where: { key: 'rewards' } });
  const structured = Array.isArray(rewards?.content) && rewards.content.every((r) => typeof r === 'object' && r !== null && 'type' in r);
  await prisma.cmsBlock.upsert({
    where: { key: 'rewards' },
    update: structured ? {} : { content: content.rewardsCatalogue as Prisma.InputJsonValue },
    create: { key: 'rewards', title: 'Rewards catalogue', content: content.rewardsCatalogue as Prisma.InputJsonValue },
  });

  const seoPages = [
    { path: '/', name: 'Home', metaTitle: 'BrightX: home cleaning and hygiene essentials', metaDescription: 'Floor cleaners, toilet cleaners, phenyl, dish wash, laundry detergent and glass cleaner from BrightX, delivered across India.' },
    { path: '/products', name: 'All products', metaTitle: 'Shop all BrightX products', metaDescription: 'Browse every BrightX home cleaning product, from 500 ml bottles to 5 L value packs.' },
  ];
  for (const page of seoPages) {
    await prisma.seoEntry.upsert({ where: { path: page.path }, update: {}, create: page });
  }
}

async function seedCatalogue(): Promise<Map<string, string>> {
  const gstRates = new Map((await prisma.gstRate.findMany()).map((r) => [r.name, r.id]));
  const warehouses = await prisma.warehouse.findMany({ orderBy: { priority: 'asc' } });
  const primary = warehouses.find((w) => w.isDefault)!;
  const secondary = warehouses.find((w) => w.code === 'BLR-01')!;

  const categoryIds = new Map<string, string>();
  for (const [index, category] of catalog.categories.entries()) {
    const record = await prisma.category.upsert({
      where: { slug: category.slug },
      update: {},
      create: {
        slug: category.slug,
        name: category.name,
        tagline: category.tagline,
        description: category.description,
        imageUrl: category.image,
        sortOrder: index,
        seoTitle: `BrightX ${category.name}`,
        seoDescription: category.description.slice(0, 300),
      },
    });
    categoryIds.set(category.slug, record.id);
  }
  const attributeIds = (await prisma.attribute.findMany()).map((a) => ({ id: a.id }));
  for (const id of categoryIds.values()) {
    await prisma.category.update({ where: { id }, data: { attributes: { connect: attributeIds } } });
  }

  const brandIds = new Map<string, string>();
  for (const brand of catalog.brands) {
    const record = await prisma.brand.upsert({
      where: { slug: brand.slug },
      update: {},
      create: {
        slug: brand.slug,
        name: brand.name,
        country: brand.origin,
        foundedYear: brand.founded,
        tagline: brand.tagline,
        description: brand.story,
        imageUrl: brand.image,
        commissionBps: 0,
      },
    });
    brandIds.set(brand.slug, record.id);
  }

  const productIds = new Map<string, string>();
  for (const product of catalog.products) {
    const existing = await prisma.product.findUnique({ where: { slug: product.slug } });
    if (existing) {
      productIds.set(product.id, existing.id);
      continue;
    }
    const colours = product.colours.length ? product.colours : [{ name: '', hex: '' }];
    const sizes = product.sizes.length ? product.sizes : [''];
    const combos = colours.flatMap((colour) => sizes.map((size) => ({ colour, size })));
    const sellable = combos.filter((c) => !product.unavailableSizes.includes(c.size));
    const perVariant = sellable.length ? Math.max(1, Math.ceil(product.stock / sellable.length)) : 0;

    const created = await prisma.product.create({
      data: {
        name: product.name,
        slug: product.slug,
        sku: product.id,
        brandId: brandIds.get(product.brand)!,
        categoryId: categoryIds.get(product.category)!,
        subcategory: product.subcategory || null,
        gstRateId: gstRates.get(gstRateFor()),
        hsnCode: HSN_BY_CATEGORY[product.category] ?? null,
        status: 'ACTIVE',
        featured: product.tags.includes('featured'),
        description: product.description,
        highlights: product.highlights,
        specs: product.specs,
        badges: product.badges,
        tags: product.tags,
        sizeLabel: product.sizeLabel,
        publishedAt: new Date(product.createdAt),
        createdAt: new Date(product.createdAt),
        seoTitle: [product.name, product.sizes.length === 1 ? product.sizes[0] : null].filter(Boolean).join(' '),
        seoDescription: product.description.slice(0, 300),
        images: {
          create: product.images.map((url, position) => ({
            url,
            position,
            alt: [product.name, product.sizes.length === 1 ? product.sizes[0] : null, position ? `image ${position + 1}` : null].filter(Boolean).join(', '),
          })),
        },
        variants: {
          create: combos.map(({ colour, size }, position) => ({
            sku:
              combos.length === 1
                ? product.id
                : [product.id, colour.name && upperSnake(colour.name), size && upperSnake(size)].filter(Boolean).join('-'),
            title: [colour.name, size].filter(Boolean).join(' / ') || 'Default',
            colour: colour.name || null,
            colourHex: colour.hex || null,
            size: size || null,
            price: rupees(product.price),
            mrp: rupees(product.mrp),
            cost: rupees(Math.round(product.price * 0.42)),
            position,
          })),
        },
      },
      include: { variants: true },
    });
    productIds.set(product.id, created.id);

    for (const variant of created.variants) {
      const available = !product.unavailableSizes.includes(variant.size ?? '') && product.stock > 0;
      const main = available ? perVariant : 0;
      const backup = available ? Math.floor(perVariant / 2) : 0;
      await prisma.inventoryItem.createMany({
        data: [
          { variantId: variant.id, warehouseId: primary.id, onHand: main, reorderPoint: 3, bin: `A-${(variant.position % 40) + 1}` },
          { variantId: variant.id, warehouseId: secondary.id, onHand: backup, reorderPoint: 2 },
        ],
      });
      const movements = [
        main > 0 && { variantId: variant.id, warehouseId: primary.id, type: 'RECEIPT' as const, quantity: main, reference: 'OPENING', note: 'Opening stock', actorName: 'Seed' },
        backup > 0 && { variantId: variant.id, warehouseId: secondary.id, type: 'RECEIPT' as const, quantity: backup, reference: 'OPENING', note: 'Opening stock', actorName: 'Seed' },
      ].filter((m) => m !== false);
      if (movements.length) await prisma.stockMovement.createMany({ data: movements });
    }
  }
  return productIds;
}

async function seedCustomers(productIds: Map<string, string>): Promise<void> {
  const ivory = await prisma.loyaltyTier.findUniqueOrThrow({ where: { name: 'Ivory' } });

  // A sample customer who can sign in to the storefront.
  const email = 'ananya.kapoor@example.com';
  if (!(await prisma.user.findUnique({ where: { email } }))) {
    const user = await prisma.user.create({
      data: {
        kind: 'CUSTOMER',
        email,
        name: 'Ananya Kapoor',
        phone: '+91 98200 45123',
        passwordHash: await hashPassword(process.env['SEED_CUSTOMER_PASSWORD'] ?? 'nova2026'),
        customer: {
          create: {
            email,
            name: 'Ananya Kapoor',
            phone: '+91 98200 45123',
            gender: 'FEMALE',
            tierId: ivory.id,
            pointsBalance: 250,
            addresses: {
              create: content.demoAddresses.map((address) => ({
                label: address.label.toUpperCase() as 'HOME' | 'WORK' | 'OTHER',
                name: address.name,
                phone: address.phone,
                line1: address.line1,
                line2: address.line2 ?? null,
                city: address.city,
                state: address.state,
                pincode: address.pincode,
                isDefault: address.isDefault,
              })),
            },
          },
        },
      },
      include: { customer: true },
    });
    await prisma.loyaltyTransaction.create({
      data: { customerId: user.customer!.id, type: 'EARN', points: 250, balanceAfter: 250, reason: 'Welcome bonus' },
    });
  }

  // Reviews come from reviewer profiles (customers without a login).
  if ((await prisma.review.count()) > 0) return;
  const reviewers = new Map<string, string>();
  for (const [productKey, reviews] of Object.entries(content.reviews)) {
    const productId = productIds.get(productKey);
    if (!productId) continue;
    const seen = new Set<string>();
    for (const review of reviews) {
      if (seen.has(review.author)) continue; // one review per customer per product
      seen.add(review.author);
      let customerId = reviewers.get(review.author);
      if (!customerId) {
        const slug = review.author.toLowerCase().replace(/[^a-z]+/g, '.').replace(/\.+$/, '');
        const customer = await prisma.customer.upsert({
          where: { email: `${slug}@reviewers.example.com` },
          update: {},
          create: { email: `${slug}@reviewers.example.com`, name: review.author, tierId: ivory.id, segment: 'REGULAR' },
        });
        customerId = customer.id;
        reviewers.set(review.author, customerId);
      }
      await prisma.review.create({
        data: {
          productId,
          customerId,
          rating: review.rating,
          title: review.title,
          body: review.body,
          authorName: review.author,
          authorLocation: review.location,
          variantLabel: review.variant ?? null,
          verifiedPurchase: review.verified,
          helpfulCount: review.helpful,
          status: 'APPROVED',
          createdAt: new Date(review.date),
        },
      });
    }
  }
}

/** Denormalised product fields. Idempotent, so it runs on every seed. */
async function refreshDenormalised(): Promise<void> {
  // Denormalised rating summary from the approved reviews.
  await prisma.$executeRaw`
    UPDATE products p SET
      rating_avg = COALESCE(r.avg, 0),
      review_count = COALESCE(r.count, 0)
    FROM (
      SELECT product_id, ROUND(AVG(rating)::numeric, 1)::float AS avg, COUNT(*)::int AS count
      FROM reviews WHERE status = 'APPROVED' GROUP BY product_id
    ) r
    WHERE p.id = r.product_id`;
  // Denormalised price range from active variants (used by price filters and sorting).
  await prisma.$executeRaw`
    UPDATE products p SET price_min = v.min, price_max = v.max
    FROM (SELECT product_id, MIN(price) AS min, MAX(price) AS max FROM product_variants WHERE status = 'ACTIVE' GROUP BY product_id) v
    WHERE p.id = v.product_id`;
}

async function main(): Promise<void> {
  // Store details as published on brightxstain.com. GSTIN is left blank until it is entered in the admin.
  // Checkout and returns values are starting points for development; confirm them in Admin > Settings.
  const initialSettings: Record<string, Prisma.InputJsonValue> = {
    store: {
      storeName: 'BrightX',
      legalName: 'Bright X Stain',
      supportEmail: 'customercare@brightxstain.com',
      supportPhone: '+91 99588 27856',
      address: 'Mo-08, Sector 121, near Shani Mandir, Noida, Uttar Pradesh 201301',
      gstin: '',
      state: 'Uttar Pradesh',
      orderPrefix: 'BX-',
    },
    checkout: {
      freeShippingThreshold: rupees(499),
      flatShippingRate: rupees(49),
      expressShippingFee: rupees(99),
      codLimit: rupees(10000),
      codFee: 0,
      giftWrapFee: 0,
    },
    returns: { returnWindowDays: 3 },
  };
  for (const [key, value] of Object.entries(initialSettings)) {
    await prisma.appSetting.upsert({ where: { key }, update: {}, create: { key, value } });
  }
  await seedAccessControl();
  await seedReferenceData();
  const productIds = await seedCatalogue();
  await seedCustomers(productIds);
  await refreshDenormalised();

  const counts = {
    products: await prisma.product.count(),
    variants: await prisma.productVariant.count(),
    reviews: await prisma.review.count(),
  };
  console.log('Seed complete.', counts);
}

try {
  await main();
} finally {
  await prisma.$disconnect();
}
