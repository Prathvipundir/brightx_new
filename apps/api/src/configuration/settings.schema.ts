import { z } from 'zod';

const paise = z.number().int().min(0);

/**
 * Runtime business configuration, edited from the admin Settings page.
 * Each group is stored as one row in `app_settings`; missing keys fall back to
 * these defaults, so adding a setting never needs a data migration.
 * Money values are paise.
 */
export const settingsSchema = {
  store: z.object({
    storeName: z.string().min(1).max(80).default('BrightX'),
    legalName: z.string().max(160).default(''),
    supportEmail: z.email().default('support@example.com'),
    supportPhone: z.string().max(30).default(''),
    address: z.string().max(300).default(''),
    gstin: z.string().max(15).default(''),
    /** Registered state: decides CGST+SGST (same state) vs IGST. */
    state: z.string().min(2).max(80).default('Maharashtra'),
    currency: z.literal('INR').default('INR'),
    timezone: z.string().default('Asia/Kolkata'),
    locale: z.string().default('en-IN'),
    orderPrefix: z.string().regex(/^[A-Z]{1,6}-?$/).default('BX-'),
  }),
  checkout: z.object({
    guestCheckout: z.boolean().default(false),
    codEnabled: z.boolean().default(true),
    /** Highest order total that may be paid cash on delivery. */
    codLimit: paise.default(2500000),
    codFee: paise.default(4900),
    freeShippingThreshold: paise.default(299900),
    flatShippingRate: paise.default(14900),
    expressShippingFee: paise.default(24900),
    giftWrapFee: paise.default(19900),
    minOrderValue: paise.default(0),
    maxQuantityPerItem: z.number().int().min(1).max(100).default(10),
    /** Unpaid online orders are cancelled (and stock released) after this. */
    reservationMinutes: z.number().int().min(5).max(1440).default(30),
  }),
  tax: z.object({
    /** Catalogue prices already include GST (standard for Indian B2C retail). */
    pricesIncludeTax: z.boolean().default(true),
  }),
  inventory: z.object({
    lowStockThreshold: z.number().int().min(0).default(5),
    allowBackorders: z.boolean().default(false),
  }),
  shipping: z.object({
    /** PIN codes starting with these prefixes are not serviceable. */
    blockedPincodePrefixes: z.array(z.string().regex(/^\d{1,6}$/)).default(['9']),
    /** PIN prefixes of metro areas that get faster delivery. */
    metroPincodePrefixes: z.array(z.string().regex(/^\d{1,6}$/)).default(['11', '40', '41', '50', '56', '60', '70']),
    metroDeliveryDays: z.number().int().min(1).default(2),
    standardDeliveryDays: z.number().int().min(1).default(4),
    expressDeliveryDays: z.number().int().min(1).default(1),
  }),
  returns: z.object({
    returnWindowDays: z.number().int().min(0).max(365).default(30),
  }),
  loyalty: z.object({
    /** What one point is worth at checkout. */
    pointValuePaise: z.number().int().min(1).default(100),
    /** Points can pay for at most this share of an order (basis points). */
    maxRedeemBps: z.number().int().min(0).max(10000).default(2000),
    minRedeemPoints: z.number().int().min(0).default(100),
    pointsExpiryMonths: z.number().int().min(1).default(12),
  }),
  reviews: z.object({
    autoApprove: z.boolean().default(false),
    requirePurchase: z.boolean().default(false),
  }),
  security: z.object({
    passwordMinLength: z.number().int().min(8).max(64).default(8),
    maxFailedLogins: z.number().int().min(3).max(20).default(5),
    lockoutMinutes: z.number().int().min(1).max(1440).default(15),
  }),
  notifications: z.object({
    orderAlertEmail: z.union([z.email(), z.literal('')]).default(''),
    lowStockAlerts: z.boolean().default(true),
  }),
  seo: z.object({
    /** Public storefront origin used for canonical URLs, the sitemap and structured data. */
    siteUrl: z.url().default('http://localhost:3000'),
    titleTemplate: z.string().max(80).default('%s | BrightX'),
    defaultTitle: z.string().max(160).default('BrightX: home cleaning and hygiene essentials'),
    defaultDescription: z.string().max(320).default('Floor cleaners, toilet cleaners, phenyl, dish wash and laundry detergent from BrightX, delivered across India.'),
    defaultOgImage: z.string().max(500).default(''),
    /** Turn off on staging so search engines never index it. */
    allowIndexing: z.boolean().default(true),
    robotsDisallow: z.array(z.string().startsWith('/').max(200)).max(50).default(['/account', '/checkout', '/cart', '/search']),
    organization: z
      .object({
        name: z.string().max(160).default('BrightX'),
        logo: z.string().max(500).default(''),
        sameAs: z.array(z.url()).max(20).default([]),
      })
      .default({ name: 'BrightX', logo: '', sameAs: [] }),
  }),
  marketing: z.object({
    abandonedCartEnabled: z.boolean().default(true),
    /** First reminder after the bag has been idle this long. */
    abandonedCartDelayMinutes: z.number().int().min(15).max(10080).default(60),
    /** Second (last) reminder, hours after the first. 0 = no second reminder. */
    abandonedCartSecondReminderHours: z.number().int().min(0).max(336).default(24),
    /** Optional code offered in the last reminder. */
    abandonedCartCouponCode: z.string().max(40).default(''),
    referralEnabled: z.boolean().default(true),
    /** Points the referrer earns when their friend's first order is delivered. */
    referrerPoints: z.number().int().min(0).max(100000).default(500),
    /** Points the new customer gets on sign-up with a referral code. */
    refereePoints: z.number().int().min(0).max(100000).default(250),
  }),
  maintenance: z.object({
    enabled: z.boolean().default(false),
    message: z.string().max(300).default('We are making a few improvements and will be back shortly.'),
  }),
} as const;

export type SettingsGroup = keyof typeof settingsSchema;
export type Settings = { [K in SettingsGroup]: z.infer<(typeof settingsSchema)[K]> };
export const SETTINGS_GROUPS = Object.keys(settingsSchema) as SettingsGroup[];

/** Groups (and fields) the storefront may read without signing in. */
export function publicSettings(settings: Settings) {
  return {
    store: {
      storeName: settings.store.storeName,
      legalName: settings.store.legalName,
      address: settings.store.address,
      supportEmail: settings.store.supportEmail,
      supportPhone: settings.store.supportPhone,
      currency: settings.store.currency,
      locale: settings.store.locale,
    },
    checkout: {
      guestCheckout: settings.checkout.guestCheckout,
      codEnabled: settings.checkout.codEnabled,
      codLimit: settings.checkout.codLimit,
      codFee: settings.checkout.codFee,
      freeShippingThreshold: settings.checkout.freeShippingThreshold,
      flatShippingRate: settings.checkout.flatShippingRate,
      expressShippingFee: settings.checkout.expressShippingFee,
      giftWrapFee: settings.checkout.giftWrapFee,
      minOrderValue: settings.checkout.minOrderValue,
      maxQuantityPerItem: settings.checkout.maxQuantityPerItem,
    },
    returns: settings.returns,
    loyalty: {
      pointValuePaise: settings.loyalty.pointValuePaise,
      maxRedeemBps: settings.loyalty.maxRedeemBps,
      minRedeemPoints: settings.loyalty.minRedeemPoints,
    },
    maintenance: settings.maintenance,
    seo: {
      siteUrl: settings.seo.siteUrl,
      titleTemplate: settings.seo.titleTemplate,
      defaultTitle: settings.seo.defaultTitle,
      defaultDescription: settings.seo.defaultDescription,
      defaultOgImage: settings.seo.defaultOgImage,
      allowIndexing: settings.seo.allowIndexing,
      organization: settings.seo.organization,
    },
    referral: { enabled: settings.marketing.referralEnabled, refereePoints: settings.marketing.refereePoints, referrerPoints: settings.marketing.referrerPoints },
  };
}
