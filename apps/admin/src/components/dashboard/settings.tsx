'use client';

import { Save } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FormFields, validateFields, type Values } from '@/components/resource/fields';
import { PageHeader } from '@/components/resource/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardHeader, Skeleton } from '@/components/ui/display';
import { errorMessage } from '@/lib/api/client';
import { emailRule, field, phoneRule } from '@/lib/resources/helpers';
import { useCtx } from '@/lib/resources/ctx';
import type { FieldDef } from '@/lib/resources/types';
import { useAdmin } from '@/lib/store';
import { cn } from '@/lib/utils';

/**
 * Each section is one API configuration group (PATCH /config/:group). Field names are
 * `group.key` (or `group.key.sub` for nested objects). Money is shown in rupees; the
 * adapter converts to paise. `bps` fields are shown as percentages.
 */
interface Section {
  id: string;
  title: string;
  description: string;
  fields: FieldDef[];
  /** Keys stored in basis points but edited as percentages. */
  bps?: string[];
}

/** Any absolute http(s) URL, including localhost during development. */
const urlRule = (v: unknown) => {
  if (!v) return undefined;
  try {
    const url = new URL(String(v));
    return url.protocol === 'http:' || url.protocol === 'https:' ? undefined : 'Use an http:// or https:// address.';
  } catch {
    return 'Enter a full URL, for example https://brightxstain.com';
  }
};

const pinPrefix = (v: unknown) =>
  (v as string[] | undefined)?.some((p) => !/^\d{1,6}$/.test(p))
    ? 'Each prefix is 1 to 6 digits.'
    : undefined;

const SECTIONS: Section[] = [
  {
    id: 'store',
    title: 'Store details',
    description: 'Shown on invoices, emails and the storefront footer.',
    fields: [
      field('store.storeName', 'Store name', 'text', { required: true }),
      field('store.legalName', 'Legal business name', 'text', {
        hint: 'Printed on tax invoices.',
      }),
      field('store.supportEmail', 'Support email', 'email', { required: true, validate: emailRule }),
      field('store.supportPhone', 'Support phone', 'tel', { validate: phoneRule }),
      field('store.address', 'Registered address', 'textarea', { span: 'full', rows: 2 }),
      field('store.gstin', 'GSTIN', 'text', {
        validate: (v) =>
          v && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(String(v))
            ? 'Enter a valid 15-character GSTIN.'
            : undefined,
      }),
      field('store.state', 'Registered state', 'text', {
        required: true,
        hint: 'Decides CGST + SGST (same state) or IGST on each order.',
      }),
      field('store.orderPrefix', 'Order number prefix', 'text', {
        required: true,
        hint: 'Applies to new orders only.',
        validate: (v) =>
          !/^[A-Z]{1,6}-?$/.test(String(v ?? ''))
            ? 'Up to 6 capital letters, optionally followed by a hyphen.'
            : undefined,
      }),
    ],
  },
  {
    id: 'checkout',
    title: 'Checkout & shipping fees',
    description: 'Payment options and what orders cost.',
    fields: [
      field('checkout.minOrderValue', 'Minimum order value', 'currency', { min: 0 }),
      field('checkout.freeShippingThreshold', 'Free standard shipping above', 'currency', { min: 0 }),
      field('checkout.flatShippingRate', 'Standard shipping fee', 'currency', { min: 0 }),
      field('checkout.expressShippingFee', 'Express shipping fee', 'currency', { min: 0 }),
      field('checkout.giftWrapFee', 'Gift wrap fee', 'currency', { min: 0 }),
      field('checkout.maxQuantityPerItem', 'Maximum quantity per item', 'number', { min: 1, max: 100 }),
      field('checkout.guestCheckout', 'Allow guest checkout', 'switch', {
        hint: 'Customers can order without creating an account.',
      }),
      field('checkout.codEnabled', 'Offer cash on delivery', 'switch'),
      field('checkout.codLimit', 'COD limit per order', 'currency', {
        min: 0,
        visible: (v) => Boolean(v['checkout.codEnabled']),
        hint: 'Orders above this must be prepaid.',
      }),
      field('checkout.codFee', 'COD fee', 'currency', {
        min: 0,
        visible: (v) => Boolean(v['checkout.codEnabled']),
      }),
      field('checkout.reservationMinutes', 'Cancel unpaid online orders after', 'number', {
        min: 5,
        max: 1440,
        suffix: 'min',
        hint: 'Reserved stock is released when an order is cancelled.',
      }),
    ],
  },
  {
    id: 'shipping',
    title: 'Delivery',
    description: 'Serviceable PIN codes and delivery estimates shown at checkout.',
    fields: [
      field('shipping.blockedPincodePrefixes', 'Unserviceable PIN prefixes', 'tags', {
        span: 'full',
        validate: pinPrefix,
      }),
      field('shipping.metroPincodePrefixes', 'Metro PIN prefixes', 'tags', {
        span: 'full',
        validate: pinPrefix,
      }),
      field('shipping.metroDeliveryDays', 'Metro delivery', 'number', { min: 1, suffix: 'days' }),
      field('shipping.standardDeliveryDays', 'Standard delivery', 'number', { min: 1, suffix: 'days' }),
      field('shipping.expressDeliveryDays', 'Express delivery', 'number', { min: 1, suffix: 'days' }),
    ],
  },
  {
    id: 'tax',
    title: 'Tax',
    description: 'GST rates are set per product from the GST rate list.',
    fields: [field('tax.pricesIncludeTax', 'Catalogue prices include GST', 'switch', { span: 'full' })],
  },
  {
    id: 'inventory',
    title: 'Inventory',
    description: 'Stock alerts and back orders.',
    fields: [
      field('inventory.lowStockThreshold', 'Default reorder point', 'number', { min: 0, suffix: 'units' }),
      field('inventory.allowBackorders', 'Allow orders when out of stock', 'switch'),
    ],
  },
  {
    id: 'returns',
    title: 'Returns & reviews',
    description: 'Return window and review moderation.',
    fields: [
      field('returns.returnWindowDays', 'Return window', 'number', {
        min: 0,
        max: 365,
        suffix: 'days',
        hint: 'Counted from delivery. Keep this in line with your published returns policy.',
      }),
      field('reviews.autoApprove', 'Publish reviews without moderation', 'switch'),
      field('reviews.requirePurchase', 'Only customers who bought the product can review', 'switch'),
    ],
  },
  {
    id: 'loyalty',
    title: 'Loyalty points',
    description: 'What points are worth and how they can be spent.',
    bps: ['maxRedeemBps'],
    fields: [
      field('loyalty.pointValuePaise', 'Value of one point', 'currency', { min: 0.01, step: 0.01 }),
      field('loyalty.maxRedeemBps', 'Points can pay for at most', 'percent', {
        min: 0,
        max: 100,
        hint: 'Share of the order total.',
      }),
      field('loyalty.minRedeemPoints', 'Minimum points to redeem', 'number', { min: 0 }),
      field('loyalty.pointsExpiryMonths', 'Points expire after', 'number', { min: 1, suffix: 'months' }),
    ],
  },
  {
    id: 'marketing',
    title: 'Marketing automation',
    description: 'Abandoned cart reminders and referrals.',
    fields: [
      field('marketing.abandonedCartEnabled', 'Send abandoned cart reminders', 'switch', { span: 'full' }),
      field('marketing.abandonedCartDelayMinutes', 'First reminder after', 'number', {
        min: 15,
        max: 10080,
        suffix: 'min',
        visible: (v) => Boolean(v['marketing.abandonedCartEnabled']),
      }),
      field('marketing.abandonedCartSecondReminderHours', 'Second reminder after', 'number', {
        min: 0,
        max: 336,
        suffix: 'hours',
        hint: '0 sends no second reminder.',
        visible: (v) => Boolean(v['marketing.abandonedCartEnabled']),
      }),
      field('marketing.abandonedCartCouponCode', 'Coupon in the last reminder', 'text', {
        hint: 'Optional. The coupon must exist and be active.',
        visible: (v) => Boolean(v['marketing.abandonedCartEnabled']),
      }),
      field('marketing.referralEnabled', 'Referral programme', 'switch', { span: 'full' }),
      field('marketing.referrerPoints', 'Points for the referrer', 'number', {
        min: 0,
        hint: 'Given when the friend’s first order is delivered.',
        visible: (v) => Boolean(v['marketing.referralEnabled']),
      }),
      field('marketing.refereePoints', 'Points for the new customer', 'number', {
        min: 0,
        visible: (v) => Boolean(v['marketing.referralEnabled']),
      }),
    ],
  },
  {
    id: 'seo',
    title: 'SEO',
    description: 'Defaults for search engines and link previews.',
    fields: [
      field('seo.siteUrl', 'Storefront URL', 'url', { required: true, validate: urlRule, span: 'full' }),
      field('seo.titleTemplate', 'Title template', 'text', { hint: '%s is replaced with the page title.' }),
      field('seo.defaultTitle', 'Default title', 'text'),
      field('seo.defaultDescription', 'Default description', 'textarea', { span: 'full', rows: 2 }),
      field('seo.defaultOgImage', 'Default share image URL', 'url', { validate: urlRule, span: 'full' }),
      field('seo.organization.name', 'Organisation name', 'text'),
      field('seo.organization.logo', 'Organisation logo URL', 'url', { validate: urlRule }),
      field('seo.organization.sameAs', 'Social profile URLs', 'tags', { span: 'full' }),
      field('seo.robotsDisallow', 'Paths hidden from search engines', 'tags', { span: 'full' }),
      field('seo.allowIndexing', 'Allow search engines to index the store', 'switch', {
        span: 'full',
        hint: 'Turn off on staging sites.',
      }),
    ],
  },
  {
    id: 'notifications',
    title: 'Staff notifications',
    description: 'Where operational alerts go.',
    fields: [
      field('notifications.orderAlertEmail', 'New order alerts', 'email', { validate: emailRule }),
      field('notifications.lowStockAlerts', 'Email low-stock alerts', 'switch'),
    ],
  },
  {
    id: 'security',
    title: 'Security',
    description: 'Password and sign-in rules for customers and staff.',
    fields: [
      field('security.passwordMinLength', 'Minimum password length', 'number', { min: 8, max: 64 }),
      field('security.maxFailedLogins', 'Lock after failed sign-ins', 'number', { min: 3, max: 20 }),
      field('security.lockoutMinutes', 'Lock for', 'number', { min: 1, max: 1440, suffix: 'min' }),
    ],
  },
  {
    id: 'maintenance',
    title: 'Maintenance mode',
    description: 'Temporarily close the storefront. Staff can still sign in.',
    fields: [
      field('maintenance.enabled', 'Storefront is in maintenance mode', 'switch', { span: 'full' }),
      field('maintenance.message', 'Message for visitors', 'textarea', {
        span: 'full',
        rows: 2,
        visible: (v) => Boolean(v['maintenance.enabled']),
        required: true,
      }),
    ],
  },
];

const BPS = new Set(SECTIONS.flatMap((s) => (s.bps ?? []).map((k) => `${s.id}.${k}`)));
const ALL_FIELDS = SECTIONS.flatMap((s) => s.fields);

/** Flattens the config groups into `group.key[.sub]` form values. */
function toValues(settings: Record<string, Record<string, unknown>>): Values {
  const values: Values = {};
  for (const def of ALL_FIELDS) {
    const [group, key, sub] = def.name.split('.') as [string, string, string?];
    let value = settings[group]?.[key];
    if (sub) value = (value as Record<string, unknown> | undefined)?.[sub];
    if (BPS.has(def.name) && typeof value === 'number') value = value / 100;
    values[def.name] = value ?? (def.type === 'tags' ? [] : def.type === 'switch' ? false : '');
  }
  return values;
}

/** Rebuilds the API body for one group from the form values. */
function groupBody(
  group: string,
  values: Values,
  current: Record<string, unknown>,
): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const def of ALL_FIELDS) {
    const [g, key, sub] = def.name.split('.') as [string, string, string?];
    if (g !== group) continue;
    let value = values[def.name];
    if (BPS.has(def.name)) value = Math.round(Number(value) * 100);
    if (sub) {
      const base = (body[key] ?? current[key] ?? {}) as Record<string, unknown>;
      body[key] = { ...base, [sub]: value };
    } else {
      body[key] = value;
    }
  }
  return body;
}

const groupOf = (name: string) => name.split('.')[0]!;

export function SettingsPage() {
  const ensure = useAdmin((state) => state.ensureSettings);
  const status = useAdmin((state) => state.status.settings);
  const signedIn = useAdmin((state) => Boolean(state.session));
  const loaded = useAdmin((state) => Object.keys(state.db.settings ?? {}).length > 0);
  const error = useAdmin((state) => state.errors.settings);
  useEffect(() => {
    if (signedIn) void ensure();
  }, [ensure, signedIn, status]);
  if (status === 'error' && !loaded)
    return (
      <Card className="p-6">
        <p className="text-danger text-sm font-medium">Settings could not load.</p>
        <p className="text-fg-3 mt-1 text-sm">{error}</p>
      </Card>
    );
  if (!loaded)
    return (
      <div className="space-y-5">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-96 rounded-xl" />
      </div>
    );
  return <SettingsForm />;
}

function SettingsForm() {
  const ctx = useCtx();
  const settings = useAdmin((state) => state.db.settings);
  const saveGroup = useAdmin((state) => state.saveSettings);
  const toast = useAdmin((state) => state.toast);
  const [values, setValues] = useState<Values>(() => toValues(settings));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [section, setSection] = useState(SECTIONS[0]!.id);

  const save = async () => {
    // Only the groups being saved are validated, so an old value elsewhere never blocks a save.
    const fields = ALL_FIELDS.filter((def) => dirty.has(groupOf(def.name)));
    const found = validateFields(fields, values, ctx, 'edit');
    setErrors(found);
    const keys = Object.keys(found);
    if (keys.length) {
      const owner = SECTIONS.find((s) => s.fields.some((f) => f.name === keys[0]));
      if (owner) setSection(owner.id);
      toast({ title: 'Check the highlighted fields', description: found[keys[0]!], tone: 'error' });
      return;
    }
    setSaving(true);
    const failed: string[] = [];
    for (const group of dirty) {
      try {
        await saveGroup(group, groupBody(group, values, settings[group] ?? {}));
      } catch (error) {
        failed.push(group);
        toast({ title: `Couldn’t save ${group} settings`, description: errorMessage(error), tone: 'error' });
      }
    }
    setSaving(false);
    setDirty(new Set(failed));
    if (!failed.length)
      toast({ title: 'Settings saved', description: 'Changes are recorded in the audit log.' });
  };

  const current = SECTIONS.find((s) => s.id === section)!;
  const sectionErrors = (id: string) =>
    SECTIONS.find((s) => s.id === id)!.fields.some((f) => errors[f.name]);

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="space-y-5 pb-16"
    >
      <PageHeader
        title="System configuration"
        description="Store-wide settings for checkout, delivery, tax, loyalty, SEO and security."
        actions={
          <Button type="submit" variant="primary" icon={<Save />} disabled={!dirty.size || saving}>
            Save changes
          </Button>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="lg:sticky lg:top-20 lg:self-start">
          <ul className="flex scrollbar-thin gap-1 overflow-x-auto lg:flex-col">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setSection(s.id)}
                  aria-current={s.id === section ? 'true' : undefined}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[13px] font-medium whitespace-nowrap',
                    s.id === section
                      ? 'bg-accent-soft text-accent-text'
                      : 'text-fg-2 hover:bg-surface-2 hover:text-fg',
                  )}
                >
                  {s.title}
                  {sectionErrors(s.id) && (
                    <span className="bg-danger size-1.5 rounded-full" aria-label="Has errors" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <Card>
          <CardHeader title={current.title} description={current.description} />
          <div className="px-5 pb-5">
            <FormFields
              key={current.id}
              fields={current.fields}
              values={values}
              onChange={(patch) => {
                setValues((prev) => ({ ...prev, ...patch }));
                setDirty((prev) => new Set([...prev, ...Object.keys(patch).map(groupOf)]));
              }}
              errors={errors}
              mode="edit"
              ctx={ctx}
            />
          </div>
        </Card>
      </div>
      {dirty.size > 0 && (
        <div className="bg-surface/95 border-border shadow-pop animate-pop-in fixed inset-x-3 bottom-3 z-30 mx-auto flex max-w-xl items-center justify-between gap-3 rounded-xl border px-4 py-2.5 backdrop-blur">
          <p className="text-fg-2 text-[13px]">Unsaved changes</p>
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={saving}
              onClick={() => {
                setValues(toValues(settings));
                setErrors({});
                setDirty(new Set());
              }}
            >
              Discard
            </Button>
            <Button size="sm" type="submit" variant="primary" disabled={saving}>
              Save
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}
