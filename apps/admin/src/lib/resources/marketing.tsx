import {
  CalendarClock,
  Copy,
  Globe,
  LayoutTemplate,
  Megaphone,
  Pause,
  Play,
  Rocket,
  Send,
  Share2,
  TicketPercent,
  Undo2,
  Zap,
} from 'lucide-react';
import { MiniTable } from '@/components/data/mini-table';
import { CmsBuilder } from '@/components/modules/cms-builder';
import { Badge, Meter } from '@/components/ui/display';
import type { Campaign, CmsPage, Coupon, Redirect, SeoEntry } from '../types';
import {
  formatDate,
  formatMoney,
  formatNumber,
  formatPercent,
  slugify,
  sum,
  timeAgo,
} from '../utils';
import {
  dateCol,
  dateFilter,
  field,
  labelled,
  mono,
  muted,
  nameCol,
  numberCol,
  opts,
  refOptions,
  slugRule,
  statusCol,
  statusFilter,
  textCol,
  uniqueIn,
  updatedCol,
  urlRule,
} from './helpers';
import type { Ctx, ResourceConfig } from './types';
import { useAdmin } from '../store';

/* --------------------------------- Coupons ---------------------------------- */

export const COUPON_TYPES = {
  percent: 'Percentage off',
  fixed: 'Fixed amount off',
  'free-shipping': 'Free shipping',
} as const;

export function describeCoupon(
  c: Pick<Coupon, 'type' | 'value' | 'maxDiscount' | 'minOrder'>,
): string {
  const base =
    c.type === 'percent'
      ? `${c.value}% off${c.maxDiscount ? ` up to ${formatMoney(c.maxDiscount)}` : ''}`
      : c.type === 'fixed'
        ? `${formatMoney(c.value)} off`
        : 'Free shipping';
  return c.minOrder ? `${base} on orders over ${formatMoney(c.minOrder)}` : base;
}

const couponState = (
  row: Pick<Coupon, 'startsAt' | 'endsAt'>,
  now = new Date().toISOString(),
): Coupon['status'] =>
  row.endsAt && row.endsAt < now
    ? 'expired'
    : row.startsAt && row.startsAt > now
      ? 'scheduled'
      : 'active';

export const couponsResource: ResourceConfig<Coupon> = {
  key: 'coupons',
  module: 'coupons',
  singular: 'discount',
  plural: 'Coupons & promotions',
  description:
    'Discount codes customers enter at checkout, and automatic promotions applied for them.',
  icon: TicketPercent,
  idPrefix: 'CPN',
  title: (row) => (row.kind === 'coupon' ? row.code : row.name),
  subtitle: (row) =>
    `${row.kind === 'coupon' ? row.name : 'Automatic promotion'} · ${describeCoupon(row)}`,
  status: (row) => row.status,
  searchText: (row) => `${row.code} ${row.name} ${row.description}`,
  defaultSort: { id: 'used', desc: true },
  columns: [
    {
      id: 'code',
      header: 'Discount',
      pinned: true,
      sortValue: (row) => (row.code || row.name).toLowerCase(),
      csv: (row) => row.code || row.name,
      cell: (row) => (
        <div className="min-w-0">
          {row.kind === 'coupon' ? (
            <span className="text-fg font-mono text-[13px] font-semibold tracking-wide">
              {row.code}
            </span>
          ) : (
            <span className="text-fg inline-flex items-center gap-1.5 font-medium">
              <Zap className="text-warning size-3.5" />
              {row.name}
            </span>
          )}
          <p className="text-fg-3 truncate text-xs">{describeCoupon(row)}</p>
        </div>
      ),
    },
    {
      id: 'kind',
      header: 'Kind',
      sortValue: (row) => row.kind,
      cell: (row) => (
        <Badge tone={row.kind === 'coupon' ? 'neutral' : 'info'}>
          {row.kind === 'coupon' ? 'Code' : 'Automatic'}
        </Badge>
      ),
    },
    {
      id: 'used',
      header: 'Redemptions',
      sortValue: (row) => row.used,
      cell: (row) =>
        row.usageLimit ? (
          <div className="w-40">
            <Meter
              inline
              value={row.used}
              max={row.usageLimit}
              label={`${formatNumber(row.used)} / ${formatNumber(row.usageLimit)}`}
            />
          </div>
        ) : (
          <span className="tabular">
            {formatNumber(row.used)} <span className="text-fg-3">/ ∞</span>
          </span>
        ),
    },
    {
      id: 'revenue',
      header: 'Attributed sales',
      align: 'right',
      sortValue: (row) => row.revenue,
      cell: (row) => <span className="tabular">{formatMoney(row.revenue)}</span>,
    },
    {
      id: 'window',
      header: 'Active dates',
      sortValue: (row) => row.startsAt,
      cell: (row) => (
        <span className="text-fg-2 whitespace-nowrap">
          {formatDate(row.startsAt)} – {row.endsAt ? formatDate(row.endsAt) : 'no end'}
        </span>
      ),
    },
    statusCol(),
    updatedCol(),
  ],
  filters: [
    statusFilter(['active', 'scheduled', 'expired', 'disabled']),
    {
      id: 'kind',
      label: 'Kind',
      type: 'multi',
      options: labelled({ coupon: 'Code', automatic: 'Automatic' }),
      value: (row) => row.kind,
    },
    {
      id: 'type',
      label: 'Discount type',
      type: 'multi',
      options: labelled(COUPON_TYPES),
      value: (row) => row.type,
    },
    {
      id: 'firstOrderOnly',
      label: 'First order only',
      type: 'boolean',
      value: (row) => row.firstOrderOnly,
    },
    dateFilter('endsAt', 'Ends'),
  ],
  stats: (rows) => [
    {
      label: 'Live discounts',
      value: formatNumber(rows.filter((c) => c.status === 'active').length),
      tone: 'success',
      filter: { status: 'active' },
    },
    {
      label: 'Scheduled',
      value: formatNumber(rows.filter((c) => c.status === 'scheduled').length),
      filter: { status: 'scheduled' },
    },
    { label: 'Redemptions', value: formatNumber(sum(rows, (c) => c.used)) },
    { label: 'Attributed sales', value: formatMoney(sum(rows, (c) => c.revenue)) },
  ],
  form: [
    {
      title: 'Discount',
      fields: [
        field('kind', 'Method', 'radio', {
          span: 'full',
          readOnly: (mode) => mode === 'edit',
          options: labelled({
            coupon: 'Discount code: customers enter it at checkout',
            automatic: 'Automatic: applied when the cart qualifies',
          }),
          display: (v) => (v === 'coupon' ? 'Discount code' : 'Automatic'),
        }),
        field('code', 'Code', 'text', {
          required: true,
          visible: (v) => v.kind === 'coupon',
          hint: 'Letters and numbers, no spaces. Case-insensitive at checkout.',
          validate: (v, values, ctx) =>
            values.kind !== 'coupon'
              ? undefined
              : !/^[A-Z0-9]{3,20}$/.test(String(v ?? '').toUpperCase())
                ? '3–20 letters or numbers.'
                : uniqueIn('coupons', 'code', 'This code already exists.')(
                    String(v).toUpperCase(),
                    values,
                    ctx,
                  ),
          display: (v) => mono(String(v || '—')),
        }),
        field('name', 'Internal name', 'text', { required: true }),
        field('description', 'Description', 'textarea', {
          span: 'full',
          rows: 2,
          hint: 'Shown to customers in the cart.',
        }),
      ],
    },
    {
      title: 'Value',
      fields: [
        field('type', 'Type', 'select', {
          required: true,
          options: labelled(COUPON_TYPES),
          display: (v) => COUPON_TYPES[v as Coupon['type']],
        }),
        field('value', 'Amount', 'number', {
          required: true,
          min: 0,
          visible: (v) => v.type !== 'free-shipping',
          hint: 'Percent for percentage discounts, rupees for fixed amounts.',
        }),
        field('maxDiscount', 'Maximum discount', 'currency', {
          min: 0,
          visible: (v) => v.type === 'percent',
          hint: '0 = no cap.',
        }),
        field('minOrder', 'Minimum order value', 'currency', { min: 0 }),
      ],
    },
    {
      title: 'Eligibility',
      fields: [
        field('appliesTo', 'Applies to', 'select', {
          options: labelled({
            all: 'Entire catalogue',
            categories: 'Specific categories',
            brands: 'Specific brands',
          }),
        }),
        field('categoryIds', 'Categories', 'multiselect', {
          span: 'full',
          visible: (v) => v.appliesTo === 'categories',
          options: refOptions(
            'categories',
            (c) => c.name,
            (c) => !c.parentId,
          ),
          display: (v, _r, ctx) =>
            (v as string[]).map((id) => ctx.get('categories', id)?.name).join(', ') || '—',
        }),
        field('brandIds', 'Brands', 'multiselect', {
          span: 'full',
          visible: (v) => v.appliesTo === 'brands',
          options: refOptions('brands', (b) => b.name),
          display: (v, _r, ctx) =>
            (v as string[]).map((id) => ctx.get('brands', id)?.name).join(', ') || '—',
        }),
        field('firstOrderOnly', 'First order only', 'switch'),
        field('combinable', 'Can combine with other discounts', 'switch'),
      ],
    },
    {
      title: 'Limits',
      fields: [
        field('usageLimit', 'Total uses', 'number', { min: 0, hint: '0 = unlimited.' }),
        field('perCustomerLimit', 'Uses per customer', 'number', {
          min: 0,
          hint: '0 = unlimited.',
        }),
      ],
    },
    {
      title: 'Schedule',
      aside: true,
      fields: [
        field('startsAt', 'Starts', 'datetime', { required: true, span: 'full' }),
        field('endsAt', 'Ends', 'datetime', {
          span: 'full',
          hint: 'Leave empty to run until disabled.',
        }),
        field('status', 'Status', 'select', {
          span: 'full',
          readOnly: true,
          hint: 'Set from the dates. Use Disable to stop it early.',
          hideOnDetail: true,
        }),
      ],
    },
  ],
  defaults: () => ({
    kind: 'coupon',
    type: 'percent',
    value: 10,
    maxDiscount: 0,
    minOrder: 0,
    usageLimit: 0,
    perCustomerLimit: 1,
    used: 0,
    revenue: 0,
    appliesTo: 'all',
    categoryIds: [],
    brandIds: [],
    firstOrderOnly: false,
    combinable: false,
    startsAt: new Date().toISOString(),
    endsAt: '',
    status: 'active',
    code: '',
    description: '',
  }),
  validate: (values) => {
    const errors: Record<string, string> = {};
    if (values.type === 'percent' && (Number(values.value) <= 0 || Number(values.value) > 90))
      errors.value = 'Between 1% and 90%.';
    if (values.type === 'fixed' && Number(values.value) <= 0) errors.value = 'Enter an amount.';
    if (
      values.type === 'fixed' &&
      Number(values.minOrder) &&
      Number(values.value) >= Number(values.minOrder)
    )
      errors.value = 'The discount is bigger than the minimum order.';
    if (values.endsAt && String(values.endsAt) <= String(values.startsAt))
      errors.endsAt = 'Must be after the start.';
    if (values.appliesTo === 'categories' && !(values.categoryIds as string[]).length)
      errors.categoryIds = 'Choose at least one category.';
    if (values.appliesTo === 'brands' && !(values.brandIds as string[]).length)
      errors.brandIds = 'Choose at least one brand.';
    return errors;
  },
  prepare: (values) => {
    const numbers = Object.fromEntries(
      ['value', 'maxDiscount', 'minOrder', 'usageLimit', 'perCustomerLimit'].map((k) => [
        k,
        Number(values[k]) || 0,
      ]),
    );
    const status =
      values.status === 'disabled'
        ? 'disabled'
        : couponState({ startsAt: String(values.startsAt), endsAt: String(values.endsAt ?? '') });
    return {
      ...values,
      ...numbers,
      code: values.kind === 'coupon' ? String(values.code).toUpperCase() : '',
      status,
    };
  },
  canDelete: (row) =>
    row.used > 0 ? 'This discount has been redeemed. Disable it to keep reporting accurate.' : true,
  actions: [
    {
      id: 'disable',
      label: 'Disable',
      icon: Pause,
      bulk: true,
      tone: 'danger',
      visible: (row) => row.status === 'active' || row.status === 'scheduled',
      confirm: {
        title: (rows) =>
          `Disable ${rows.length === 1 ? rows[0]!.code || rows[0]!.name : `${rows.length} discounts`}?`,
        description:
          'Customers will no longer be able to use it. Existing orders keep their discount.',
        confirmLabel: 'Disable',
      },
      run: async (rows, ctx) => {
        await ctx.updateMany(
          'coupons',
          rows.map((r) => r.id),
          { status: 'disabled' },
          'disable',
        );
        ctx.toast({ title: 'Discount disabled' });
      },
    },
    {
      id: 'enable',
      label: 'Re-enable',
      icon: Play,
      bulk: true,
      visible: (row) => row.status === 'disabled',
      run: async (rows, ctx) => {
        for (const row of rows)
          await ctx.update('coupons', row.id, { status: couponState(row) }, { action: 'enable' });
        ctx.toast({ title: 'Discount re-enabled' });
      },
    },
    {
      id: 'extend',
      label: 'Extend end date',
      icon: CalendarClock,
      form: {
        title: 'Extend discount',
        fields: [field('endsAt', 'New end date', 'datetime', { required: true, span: 'full' })],
        initial: (rows) => ({ endsAt: rows[0]!.endsAt || new Date().toISOString() }),
        submitLabel: 'Extend',
      },
      run: async ([row], ctx, values) => {
        await ctx.update(
          'coupons',
          row!.id,
          {
            endsAt: String(values.endsAt),
            status:
              row!.status === 'disabled'
                ? 'disabled'
                : couponState({ startsAt: row!.startsAt, endsAt: String(values.endsAt) }),
          },
          { action: 'extend' },
        );
        ctx.toast({
          title: 'End date updated',
          description: formatDate(String(values.endsAt), true),
        });
      },
    },
    {
      id: 'duplicate',
      label: 'Duplicate',
      icon: Copy,
      run: async ([row], ctx) => {
        const id = await ctx.create('coupons', {
          ...row!,
          code: row!.code ? `${row!.code.slice(0, 16)}2` : '',
          name: `${row!.name} (copy)`,
          used: 0,
          revenue: 0,
          status: 'disabled',
        });
        ctx.toast({
          title: 'Discount duplicated',
          description: 'Saved as disabled so you can review it.',
        });
        ctx.navigate(`/coupons/${id}/edit`);
      },
    },
  ],
  detail: {
    summary: (row) => [
      {
        label: 'Redemptions',
        value: formatNumber(row.used),
        hint: row.usageLimit
          ? `${formatNumber(Math.max(0, row.usageLimit - row.used))} left`
          : 'No limit',
      },
      {
        label: 'Attributed sales',
        value: formatMoney(row.revenue),
        hint: row.used ? `${formatMoney(row.revenue / row.used)} average order` : undefined,
      },
      {
        label: 'Ends',
        value: row.endsAt ? formatDate(row.endsAt) : 'No end date',
        hint: row.endsAt ? timeAgo(row.endsAt) : undefined,
      },
    ],
    tabs: [
      {
        id: 'orders',
        label: 'Orders',
        count: (row, ctx) =>
          row.code ? ctx.db.orders.filter((o) => o.couponCode === row.code).length : 0,
        render: (row, ctx) => (
          <MiniTable
            rows={row.code ? ctx.db.orders.filter((o) => o.couponCode === row.code) : []}
            href={(o) => `/orders/${o.id}`}
            max={15}
            empty={
              row.code
                ? 'No orders have used this code yet.'
                : 'Automatic promotions are reported in aggregate only.'
            }
            columns={[
              { header: 'Order', cell: (o) => <span className="font-medium">{o.id}</span> },
              { header: 'Customer', cell: (o) => ctx.get('customers', o.customerId)?.name },
              { header: 'Date', cell: (o) => formatDate(o.createdAt) },
              { header: 'Discount', align: 'right', cell: (o) => formatMoney(o.discount) },
              { header: 'Total', align: 'right', cell: (o) => formatMoney(o.total) },
            ]}
          />
        ),
      },
    ],
  },
};

/* -------------------------------- Campaigns --------------------------------- */

export const CAMPAIGN_CHANNELS = {
  email: 'Email',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  push: 'App push',
} as const;
const SEGMENT_LABELS = {
  new: 'New customers',
  regular: 'Regular customers',
  vip: 'VIP customers',
  'at-risk': 'At-risk customers',
} as const;

const audienceLabel = (row: Pick<Campaign, 'segments' | 'tierIds' | 'audienceTags'>, ctx: Ctx) => {
  const parts = [
    ...row.segments.map((s) => SEGMENT_LABELS[s as keyof typeof SEGMENT_LABELS] ?? s),
    ...row.tierIds.map((id) => `${ctx.get('loyalty-tiers', id)?.name ?? 'Tier'} tier`),
    ...row.audienceTags.map((t) => `#${t}`),
  ];
  return parts.length ? parts.join(', ') : 'All subscribed customers';
};
const rate = (part: number, whole: number) => (whole ? (part / whole) * 100 : 0);
const EDITABLE: Campaign['status'][] = ['draft', 'scheduled'];

export const campaignsResource: ResourceConfig<Campaign> = {
  key: 'campaigns',
  module: 'marketing',
  singular: 'campaign',
  plural: 'Marketing campaigns',
  description:
    'Email, SMS, WhatsApp and push campaigns to customers who opted in. Sending needs the channel’s integration connected.',
  icon: Megaphone,
  idPrefix: 'CMP',
  title: (row) => row.name,
  subtitle: (row, ctx) =>
    `${CAMPAIGN_CHANNELS[row.channel]} · ${audienceLabel(row, ctx)}${row.scheduledAt ? ` · ${formatDate(row.scheduledAt, true)}` : ''}`,
  status: (row) => row.status,
  searchText: (row) => `${row.name} ${row.subject} ${row.couponCode}`,
  defaultSort: { id: 'createdAt', desc: true },
  columns: [
    nameCol({ title: (row) => row.name, sub: (row) => row.subject || CAMPAIGN_CHANNELS[row.channel] }),
    textCol('channel', 'Channel', (row) => CAMPAIGN_CHANNELS[row.channel]),
    textCol('audience', 'Audience', (row, ctx) => audienceLabel(row, ctx)),
    numberCol('targeted', 'Recipients', (row) => row.targeted),
    numberCol('sent', 'Sent', (row) => row.sent),
    {
      id: 'failed',
      header: 'Failed',
      align: 'right',
      sortValue: (row) => row.failed,
      cell: (row) =>
        row.failed ? (
          <span className="tabular text-danger">{formatNumber(row.failed)}</span>
        ) : (
          muted('—')
        ),
    },
    dateCol('scheduledAt', 'Scheduled', { time: true }),
    statusCol(),
    dateCol('createdAt', 'Created', { relative: true, defaultHidden: true }),
  ],
  filters: [
    statusFilter(['draft', 'scheduled', 'sending', 'sent', 'cancelled', 'failed']),
    {
      id: 'channel',
      label: 'Channel',
      type: 'multi',
      options: labelled(CAMPAIGN_CHANNELS),
      value: (row) => row.channel,
    },
    dateFilter('createdAt', 'Created'),
  ],
  stats: (rows) => [
    {
      label: 'Drafts',
      value: formatNumber(rows.filter((c) => c.status === 'draft').length),
      filter: { status: 'draft' },
    },
    {
      label: 'Scheduled',
      value: formatNumber(rows.filter((c) => c.status === 'scheduled').length),
      tone: 'info',
      filter: { status: 'scheduled' },
    },
    { label: 'Messages sent', value: formatNumber(sum(rows, (c) => c.sent)) },
    {
      label: 'Delivery failures',
      value: formatPercent(rate(sum(rows, (c) => c.failed), sum(rows, (c) => c.sent + c.failed))),
      tone: 'warning',
    },
  ],
  form: [
    {
      title: 'Campaign',
      fields: [
        field('name', 'Name', 'text', { required: true, span: 'full', placeholder: 'e.g. Monsoon cleaning reminder' }),
        field('channel', 'Channel', 'select', {
          required: true,
          options: labelled(CAMPAIGN_CHANNELS),
          display: (v) => CAMPAIGN_CHANNELS[v as Campaign['channel']],
        }),
        field('subject', 'Subject', 'text', {
          visible: (v) => v.channel === 'email' || v.channel === 'push',
          hint: 'Email subject or push title.',
        }),
        field('content', 'Message', 'textarea', {
          required: true,
          span: 'full',
          rows: 6,
          hint: 'You can use {{name}} and {{storeName}}. Only make claims you can back up.',
        }),
        field('templateName', 'WhatsApp template', 'text', {
          visible: (v) => v.channel === 'whatsapp',
          hint: 'Business-initiated WhatsApp messages must use a template approved by Meta.',
        }),
        field('url', 'Link', 'url', { validate: (v) => (v ? urlRule(v) : undefined) }),
        field('couponCode', 'Coupon code', 'select', {
          options: (ctx) => [
            { value: '', label: 'None' },
            ...ctx.db.coupons
              .filter((c) => c.kind === 'coupon' && c.status !== 'disabled')
              .map((c) => ({ value: c.code, label: `${c.code} · ${describeCoupon(c)}` })),
          ],
        }),
      ],
    },
    {
      title: 'Audience',
      aside: true,
      description: 'Only customers who opted in to this channel receive it.',
      fields: [
        field('segments', 'Segments', 'multiselect', {
          span: 'full',
          options: labelled(SEGMENT_LABELS),
          hint: 'Leave empty for everyone.',
          display: (v) =>
            (v as string[]).map((s) => SEGMENT_LABELS[s as keyof typeof SEGMENT_LABELS]).join(', ') ||
            'Everyone',
        }),
        field('tierIds', 'Loyalty tiers', 'multiselect', {
          span: 'full',
          options: refOptions('loyalty-tiers', (t) => t.name),
          display: (v, _r, ctx) =>
            (v as string[]).map((id) => ctx.get('loyalty-tiers', id)?.name).join(', ') || 'Any',
        }),
        field('audienceTags', 'Customer tags', 'tags', { span: 'full' }),
      ],
    },
  ],
  defaults: () => ({
    channel: 'email',
    segments: [],
    tierIds: [],
    audienceTags: [],
    subject: '',
    content: '',
    couponCode: '',
    url: '',
    templateName: '',
  }),
  validate: (values) =>
    values.channel === 'email' && !String(values.subject ?? '').trim()
      ? { subject: 'Emails need a subject.' }
      : {},
  canEdit: (row) => EDITABLE.includes(row.status),
  canDelete: (row) =>
    EDITABLE.includes(row.status) || row.status === 'cancelled'
      ? true
      : 'Sent campaigns are kept for reporting.',
  actions: [
    {
      id: 'schedule',
      label: 'Schedule or send',
      icon: Send,
      primary: true,
      visible: (row) => row.status === 'draft',
      form: {
        title: (rows) => `Send ${rows[0]!.name}`,
        description:
          'Leave the time empty to start sending now. Sending fails if the channel’s integration isn’t connected.',
        fields: [field('scheduledAt', 'Send at', 'datetime', { span: 'full' })],
        initial: () => ({ scheduledAt: '' }),
        submitLabel: 'Confirm',
      },
      run: async ([row], ctx, values) => {
        await ctx.api(`/marketing/campaigns/${row!.id}/schedule`, {
          method: 'POST',
          body: values.scheduledAt ? { scheduledAt: new Date(String(values.scheduledAt)).toISOString() } : {},
        });
        await ctx.refresh('campaigns');
        ctx.toast({
          title: values.scheduledAt ? 'Campaign scheduled' : 'Campaign sending',
          description: values.scheduledAt ? formatDate(String(values.scheduledAt), true) : undefined,
        });
      },
    },
    {
      id: 'test',
      label: 'Send a test',
      icon: Rocket,
      visible: (row) => EDITABLE.includes(row.status),
      form: {
        title: 'Send a test',
        description: (rows) =>
          rows[0]!.channel === 'email'
            ? 'Sends this message to one email address through the real provider.'
            : 'Sends this message to one phone number (or push device) through the real provider.',
        fields: [field('to', 'Send to', 'text', { required: true, span: 'full' })],
        submitLabel: 'Send test',
      },
      run: async ([row], ctx, values) => {
        await ctx.api(`/marketing/campaigns/${row!.id}/test`, {
          method: 'POST',
          body: { to: String(values.to) },
        });
        ctx.toast({ title: 'Test sent', description: String(values.to) });
      },
    },
    {
      id: 'cancel',
      label: 'Cancel',
      icon: Pause,
      tone: 'danger',
      visible: (row) => row.status === 'scheduled' || row.status === 'sending',
      confirm: {
        title: 'Cancel this campaign?',
        description: 'Messages already sent can’t be recalled.',
        confirmLabel: 'Cancel campaign',
      },
      run: async ([row], ctx) => {
        await ctx.api(`/marketing/campaigns/${row!.id}/cancel`, { method: 'POST' });
        await ctx.refresh('campaigns');
        ctx.toast({ title: 'Campaign cancelled' });
      },
    },
    {
      id: 'duplicate',
      label: 'Duplicate',
      icon: Copy,
      run: async ([row], ctx) => {
        const id = await ctx.create('campaigns', { ...row!, name: `${row!.name} (copy)` });
        ctx.toast({ title: 'Campaign duplicated', description: 'Saved as a draft.' });
        ctx.navigate(`/campaigns/${id}/edit`);
      },
    },
  ],
  detail: {
    summary: (row, ctx) => [
      { label: 'Audience', value: audienceLabel(row, ctx) },
      {
        label: 'Recipients',
        value: formatNumber(row.targeted),
        hint: row.skipped ? `${formatNumber(row.skipped)} skipped (no consent or contact)` : undefined,
      },
      {
        label: 'Sent',
        value: formatNumber(row.sent),
        hint: row.failed ? `${formatNumber(row.failed)} failed` : undefined,
      },
      {
        label: row.completedAt ? 'Finished' : row.scheduledAt ? 'Scheduled for' : 'Created',
        value: formatDate(row.completedAt || row.scheduledAt || row.createdAt, true),
        hint: row.owner ? `By ${row.owner}` : undefined,
      },
    ],
    tabs: [
      {
        id: 'message',
        label: 'Message',
        render: (row) => (
          <div className="space-y-3 p-5">
            {row.subject && <p className="text-fg font-semibold">{row.subject}</p>}
            <p className="text-fg-2 text-sm leading-relaxed whitespace-pre-line">{row.content}</p>
            {(row.url || row.couponCode) && (
              <p className="text-fg-3 text-xs">
                {[row.url, row.couponCode && `Coupon ${row.couponCode}`].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        ),
      },
    ],
  },
};

/* ----------------------------------- SEO ------------------------------------ */

const seoSiblings = [
  { key: 'seo', label: 'Page metadata' },
  { key: 'redirects', label: 'Redirects' },
];

function seoScore(
  row: Pick<SeoEntry, 'metaTitle' | 'metaDescription' | 'ogImage' | 'canonical' | 'keywords'>,
): number {
  let score = 0;
  const t = row.metaTitle.length;
  const d = row.metaDescription.length;
  if (t >= 30 && t <= 60) score += 35;
  else if (t > 0) score += 15;
  if (d >= 120 && d <= 160) score += 35;
  else if (d > 0) score += 15;
  if (row.ogImage) score += 10;
  if (row.canonical) score += 10;
  if (row.keywords.length) score += 10;
  return score;
}

export function seoIssues(row: SeoEntry): string[] {
  const issues: string[] = [];
  if (!row.metaTitle) issues.push('Missing meta title');
  else if (row.metaTitle.length > 60)
    issues.push(`Title is ${row.metaTitle.length} characters (over 60)`);
  else if (row.metaTitle.length < 30) issues.push('Title is short (under 30 characters)');
  if (!row.metaDescription) issues.push('Missing meta description');
  else if (row.metaDescription.length > 160)
    issues.push(`Description is ${row.metaDescription.length} characters (over 160)`);
  else if (row.metaDescription.length < 120)
    issues.push('Description is short (under 120 characters)');
  if (!row.ogImage) issues.push('No social sharing image');
  if (row.robots !== 'index,follow' && row.includeInSitemap)
    issues.push('Noindex page is listed in the sitemap');
  return issues;
}

const ENTITY_TYPES = {
  page: 'Page',
  product: 'Product',
  category: 'Category',
  brand: 'Brand',
  blog: 'Journal',
} as const;

export const seoResource: ResourceConfig<SeoEntry> = {
  key: 'seo',
  module: 'seo',
  singular: 'SEO entry',
  plural: 'SEO',
  description: 'Search titles, descriptions, indexing rules and social previews for every URL.',
  icon: Globe,
  idPrefix: 'SEO',
  siblings: seoSiblings,
  title: (row) => row.name,
  subtitle: (row) => `brightxstain.com${row.path}`,
  searchText: (row) => `${row.name} ${row.path} ${row.metaTitle} ${row.keywords.join(' ')}`,
  defaultSort: { id: 'score', desc: false },
  columns: [
    nameCol({ title: (row) => row.name, sub: (row) => row.path, width: 'min-w-60' }),
    {
      id: 'entityType',
      header: 'Type',
      sortValue: (row) => row.entityType,
      cell: (row) => <Badge>{ENTITY_TYPES[row.entityType]}</Badge>,
    },
    {
      id: 'score',
      header: 'Score',
      sortValue: (row) => seoScore(row),
      cell: (row) => {
        const score = seoScore(row);
        return (
          <div className="w-32">
            <Meter
              inline
              value={score}
              max={100}
              tone={score >= 80 ? 'success' : score >= 50 ? 'warning' : 'danger'}
              label={`${score}`}
            />
          </div>
        );
      },
    },
    {
      id: 'issues',
      header: 'Issues',
      sortValue: (row) => seoIssues(row).length,
      cell: (row) => {
        const issues = seoIssues(row);
        return issues.length ? (
          <span className="text-fg-2 block max-w-72 truncate" title={issues.join('\n')}>
            {issues[0]}
            {issues.length > 1 && <span className="text-fg-3"> +{issues.length - 1}</span>}
          </span>
        ) : (
          <span className="text-success">None</span>
        );
      },
    },
    {
      id: 'robots',
      header: 'Indexing',
      sortValue: (row) => row.robots,
      cell: (row) =>
        row.robots === 'index,follow' ? (
          <span className="text-fg-2">Indexed</span>
        ) : (
          <Badge tone="warning">Noindex</Badge>
        ),
    },
    {
      id: 'sitemap',
      header: 'Sitemap',
      defaultHidden: true,
      sortValue: (row) => (row.includeInSitemap ? 1 : 0),
      cell: (row) => (row.includeInSitemap ? 'Yes' : muted('No')),
    },
    updatedCol(),
  ],
  filters: [
    {
      id: 'entityType',
      label: 'Type',
      type: 'multi',
      options: labelled(ENTITY_TYPES),
      value: (row) => row.entityType,
    },
    {
      id: 'health',
      label: 'Health',
      type: 'multi',
      options: labelled({
        good: 'Good (80+)',
        fair: 'Needs work (50–79)',
        poor: 'Poor (under 50)',
      }),
      value: (row) => {
        const s = seoScore(row);
        return s >= 80 ? 'good' : s >= 50 ? 'fair' : 'poor';
      },
    },
    {
      id: 'robots',
      label: 'Indexing',
      type: 'multi',
      options: labelled({
        index: 'Indexed',
        'noindex-follow': 'Noindex, follow',
        'noindex-nofollow': 'Noindex, nofollow',
      }),
      value: (row) => (row.robots === 'index,follow' ? 'index' : row.robots.replace(',', '-')),
    },
    {
      id: 'missing',
      label: 'Missing description',
      type: 'boolean',
      value: (row) => !row.metaDescription,
    },
  ],
  stats: (rows) => [
    {
      label: 'Average score',
      value: `${Math.round(rows.length ? sum(rows, seoScore) / rows.length : 0)}/100`,
    },
    {
      label: 'Needs attention',
      value: formatNumber(rows.filter((r) => seoScore(r) < 50).length),
      tone: 'danger',
      filter: { health: 'poor' },
    },
    {
      label: 'Missing descriptions',
      value: formatNumber(rows.filter((r) => !r.metaDescription).length),
      tone: 'warning',
      filter: { missing: 'true' },
    },
    {
      label: 'Not indexed',
      value: formatNumber(rows.filter((r) => r.robots !== 'index,follow').length),
      filter: { robots: 'noindex-follow,noindex-nofollow' },
    },
  ],
  form: [
    {
      title: 'Page',
      fields: [
        field('name', 'Name', 'text', { required: true }),
        field('entityType', 'Type', 'select', {
          options: labelled(ENTITY_TYPES),
          display: (v) => ENTITY_TYPES[v as SeoEntry['entityType']],
        }),
        field('path', 'URL path', 'text', {
          required: true,
          span: 'full',
          validate: (v, values, ctx) =>
            !String(v ?? '').startsWith('/')
              ? 'Paths start with /'
              : uniqueIn('seo', 'path', 'This path already has an entry.')(v, values, ctx),
          display: (v) => mono(String(v)),
        }),
      ],
    },
    {
      title: 'Search result',
      description: 'How the page appears on Google.',
      fields: [
        field('metaTitle', 'Meta title', 'text', {
          span: 'full',
          hint: '30–60 characters works best.',
        }),
        field('metaDescription', 'Meta description', 'textarea', {
          span: 'full',
          rows: 3,
          hint: '120–160 characters works best.',
        }),
        field('keywords', 'Focus keywords', 'tags', { span: 'full' }),
        field('canonical', 'Canonical URL', 'url', {
          span: 'full',
          validate: urlRule,
          hint: 'Leave empty to use the page’s own URL.',
        }),
      ],
    },
    {
      title: 'Social sharing',
      fields: [field('ogImage', 'Sharing image URL', 'image', { span: 'full', validate: urlRule })],
    },
    {
      title: 'Indexing',
      aside: true,
      fields: [
        field('robots', 'Robots', 'select', {
          span: 'full',
          options: labelled({
            'index,follow': 'Index, follow',
            'noindex,follow': 'Noindex, follow',
            'noindex,nofollow': 'Noindex, nofollow',
          }),
        }),
        field('includeInSitemap', 'Include in sitemap.xml', 'switch', { span: 'full' }),
      ],
    },
  ],
  defaults: () => ({
    entityType: 'page',
    robots: 'index,follow',
    includeInSitemap: true,
    keywords: [],
    canonical: '',
    ogImage: '',
    metaTitle: '',
    metaDescription: '',
  }),
  canDelete: true,
  actions: [
    {
      id: 'autofill',
      label: 'Fill missing from page name',
      icon: Zap,
      bulk: true,
      visible: (row) => !row.metaTitle || !row.metaDescription,
      run: async (rows, ctx) => {
        for (const row of rows) {
          await ctx.update(
            'seo',
            row.id,
            {
              metaTitle: row.metaTitle || `${row.name} | BrightX`.slice(0, 60),
              metaDescription:
                row.metaDescription ||
                `Shop ${row.name} from BrightX home cleaning, delivered across India.`.slice(0, 160),
            },
            { action: 'autofill' },
          );
        }
        ctx.toast({
          title: 'Metadata filled',
          description: `${rows.length} page${rows.length > 1 ? 's' : ''} updated. Review before publishing.`,
        });
      },
    },
    {
      id: 'noindex',
      label: 'Hide from search',
      icon: Undo2,
      bulk: true,
      visible: (row) => row.robots === 'index,follow',
      run: async (rows, ctx) => {
        await ctx.updateMany(
          'seo',
          rows.map((r) => r.id),
          { robots: 'noindex,follow', includeInSitemap: false },
          'noindex',
        );
        ctx.toast({ title: 'Hidden from search engines' });
      },
    },
  ],
  detail: {
    summary: (row) => [
      {
        label: 'SEO score',
        value: `${seoScore(row)}/100`,
        hint: `${seoIssues(row).length} issue${seoIssues(row).length === 1 ? '' : 's'}`,
      },
      { label: 'Title length', value: `${row.metaTitle.length} chars`, hint: 'Target 30–60' },
      {
        label: 'Description length',
        value: `${row.metaDescription.length} chars`,
        hint: 'Target 120–160',
      },
    ],
    tabs: [
      {
        id: 'preview',
        label: 'Search preview',
        render: (row) => (
          <div className="space-y-6 p-5">
            <div className="border-border max-w-2xl rounded-xl border bg-white p-5 font-[arial,sans-serif]">
              <p className="text-[12px] text-[#202124]">
                brightxstain.com{' '}
                <span className="text-[#5f6368]">
                  › {row.path.split('/').filter(Boolean).join(' › ')}
                </span>
              </p>
              <p className="mt-1 truncate text-[20px] leading-snug text-[#1a0dab]">
                {row.metaTitle || row.name}
              </p>
              <p className="mt-1 line-clamp-2 text-[14px] leading-snug text-[#4d5156]">
                {row.metaDescription ||
                  'Google will pick text from the page because no description is set.'}
              </p>
            </div>
            <div>
              <h3 className="text-fg text-sm font-semibold">Checks</h3>
              <ul className="mt-2 space-y-1.5 text-sm">
                {seoIssues(row).length === 0 && (
                  <li className="text-success">Everything looks good.</li>
                )}
                {seoIssues(row).map((issue) => (
                  <li key={issue} className="text-fg-2 flex items-center gap-2">
                    <span className="bg-warning size-1.5 rounded-full" aria-hidden />
                    {issue}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ),
      },
    ],
  },
};

export const redirectsResource: ResourceConfig<Redirect> = {
  key: 'redirects',
  module: 'seo',
  singular: 'redirect',
  plural: 'Redirects',
  description: 'Send old URLs to new ones so links and rankings aren’t lost.',
  icon: Share2,
  idPrefix: 'RDR',
  siblings: seoSiblings,
  title: (row) => row.from,
  subtitle: (row) => `${row.type} → ${row.to}`,
  status: (row) => row.status,
  searchText: (row) => `${row.from} ${row.to} ${row.note}`,
  defaultSort: { id: 'hits', desc: true },
  columns: [
    {
      id: 'from',
      header: 'From',
      pinned: true,
      sortValue: (row) => row.from,
      cell: (row) => <span className="text-fg font-mono text-xs">{row.from}</span>,
    },
    {
      id: 'to',
      header: 'To',
      sortValue: (row) => row.to,
      cell: (row) => <span className="text-fg-2 font-mono text-xs">{row.to}</span>,
    },
    {
      id: 'type',
      header: 'Type',
      sortValue: (row) => row.type,
      cell: (row) => (
        <Badge tone={row.type === '301' ? 'neutral' : 'info'}>
          {row.type === '301' ? '301 permanent' : '302 temporary'}
        </Badge>
      ),
    },
    numberCol('hits', 'Hits (90d)'),
    textCol('note', 'Note', undefined, { defaultHidden: true }),
    statusCol(),
    updatedCol(),
  ],
  filters: [
    statusFilter(['active', 'inactive']),
    {
      id: 'type',
      label: 'Type',
      type: 'multi',
      options: labelled({ '301': '301 permanent', '302': '302 temporary' }),
      value: (row) => row.type,
    },
  ],
  form: [
    {
      title: 'Redirect',
      fields: [
        field('from', 'Old path', 'text', {
          required: true,
          span: 'full',
          placeholder: '/old-page',
          validate: (v, values, ctx) =>
            !String(v ?? '').startsWith('/')
              ? 'Paths start with /'
              : uniqueIn('redirects', 'from', 'A redirect from this path already exists.')(
                  v,
                  values,
                  ctx,
                ),
        }),
        field('to', 'Redirect to', 'text', {
          required: true,
          span: 'full',
          placeholder: '/new-page or https://…',
          validate: (v) =>
            !/^(\/|https?:\/\/)/.test(String(v ?? ''))
              ? 'Use a path starting with / or a full URL.'
              : undefined,
        }),
        field('type', 'Type', 'radio', {
          span: 'full',
          options: labelled({
            '301': '301 permanent: passes search ranking',
            '302': '302 temporary: for short-lived campaigns',
          }),
        }),
        field('note', 'Note', 'text', { span: 'full' }),
      ],
    },
    {
      title: 'Status',
      aside: true,
      fields: [
        field('status', 'Status', 'select', { span: 'full', options: opts('active', 'inactive') }),
      ],
    },
  ],
  defaults: () => ({ type: '301', status: 'active', hits: 0, note: '' }),
  validate: (values, ctx) => {
    if (values.from === values.to) return { to: 'A page can’t redirect to itself.' };
    const loop = ctx.db.redirects.find((r) => r.from === values.to && r.to === values.from);
    return loop ? { to: `This would create a loop with ${loop.from} → ${loop.to}.` } : {};
  },
  toggle: { field: 'status', on: 'active', off: 'inactive' },
  canDelete: true,
};

/* ------------------------------------ CMS ----------------------------------- */

const PAGE_TYPES = {
  home: 'Homepage',
  landing: 'Landing page',
  content: 'Content page',
  blog: 'Journal post',
} as const;

export const cmsResource: ResourceConfig<CmsPage> = {
  key: 'cms',
  module: 'cms',
  singular: 'page',
  plural: 'Website pages',
  description:
    'Storefront pages built from sections: the homepage hero, product rails, collections and more.',
  icon: LayoutTemplate,
  idPrefix: 'PG',
  title: (row) => row.title,
  subtitle: (row) => `/${row.slug} · ${PAGE_TYPES[row.type]} · by ${row.author}`,
  status: (row) => row.status,
  searchText: (row) => `${row.title} ${row.slug} ${row.author} ${row.excerpt}`,
  defaultSort: { id: 'updatedAt', desc: true },
  columns: [
    nameCol({ title: (row) => row.title, sub: (row) => `/${row.slug}`, width: 'min-w-60' }),
    {
      id: 'type',
      header: 'Type',
      sortValue: (row) => row.type,
      cell: (row) => <Badge>{PAGE_TYPES[row.type]}</Badge>,
    },
    numberCol('sections', 'Sections', (row) => row.sections.length),
    textCol('author', 'Author'),
    dateCol('publishAt', 'Publish date'),
    statusCol(),
    dateCol('updatedAt', 'Updated', { relative: true }),
  ],
  filters: [
    statusFilter(['published', 'draft', 'scheduled']),
    {
      id: 'type',
      label: 'Type',
      type: 'multi',
      options: labelled(PAGE_TYPES),
      value: (row) => row.type,
    },
    {
      id: 'author',
      label: 'Author',
      type: 'multi',
      options: (ctx) =>
        [...new Set(ctx.db.cms.map((p) => p.author))].map((a) => ({ value: a, label: a })),
      value: (row) => row.author,
    },
  ],
  stats: (rows) => [
    {
      label: 'Published',
      value: formatNumber(rows.filter((p) => p.status === 'published').length),
      filter: { status: 'published' },
    },
    {
      label: 'Drafts',
      value: formatNumber(rows.filter((p) => p.status === 'draft').length),
      filter: { status: 'draft' },
    },
    {
      label: 'Scheduled',
      value: formatNumber(rows.filter((p) => p.status === 'scheduled').length),
      tone: 'info',
      filter: { status: 'scheduled' },
    },
  ],
  form: [
    {
      title: 'Page',
      description: 'Add and arrange sections from the page’s Builder tab after saving.',
      fields: [
        field('title', 'Title', 'text', { required: true, span: 'full' }),
        field('slug', 'URL', 'text', {
          prefix: '/',
          derive: { from: 'title', transform: slugify },
          validate: (v, values, ctx) =>
            values.type === 'home'
              ? undefined
              : !v
                ? 'Enter a URL.'
                : (slugRule(v) ??
                  uniqueIn('cms', 'slug', 'Another page uses this URL.')(v, values, ctx)),
        }),
        field('type', 'Type', 'select', {
          options: labelled(PAGE_TYPES),
          display: (v) => PAGE_TYPES[v as CmsPage['type']],
        }),
        field('excerpt', 'Summary', 'textarea', { span: 'full', rows: 2 }),
      ],
    },
    {
      title: 'Search engine listing',
      fields: [
        field('seoTitle', 'Meta title', 'text', { span: 'full' }),
        field('seoDescription', 'Meta description', 'textarea', { span: 'full', rows: 2 }),
      ],
    },
    {
      title: 'Publishing',
      aside: true,
      fields: [
        field('status', 'Status', 'select', {
          span: 'full',
          options: opts('draft', 'scheduled', 'published'),
        }),
        field('publishAt', 'Publish at', 'datetime', {
          span: 'full',
          visible: (v) => v.status === 'scheduled',
          required: true,
        }),
        field('author', 'Author', 'select', {
          span: 'full',
          options: (ctx) =>
            ctx.db.users
              .filter((u) => u.status === 'active')
              .map((u) => ({ value: u.name, label: u.name })),
        }),
      ],
    },
  ],
  defaults: (ctx) => ({
    type: 'landing',
    status: 'draft',
    author: useAdmin.getState().session?.user.name ?? '',
    sections: [],
    publishAt: '',
    excerpt: '',
    seoTitle: '',
    seoDescription: '',
  }),
  prepare: (values) => ({
    ...values,
    publishAt:
      values.status === 'published' && !values.publishAt
        ? new Date().toISOString()
        : values.publishAt,
  }),
  canDelete: (row) => (row.type === 'home' ? 'The homepage can’t be deleted.' : true),
  actions: [
    {
      id: 'publish',
      label: 'Publish',
      icon: Rocket,
      primary: true,
      bulk: true,
      visible: (row) => row.status !== 'published',
      run: async (rows, ctx) => {
        for (const row of rows)
          await ctx.update(
            'cms',
            row.id,
            { status: 'published', publishAt: new Date().toISOString() },
            { action: 'publish' },
          );
        ctx.toast({ title: `${rows.length} page${rows.length > 1 ? 's' : ''} published` });
      },
    },
    {
      id: 'unpublish',
      label: 'Unpublish',
      icon: Undo2,
      bulk: true,
      visible: (row) => row.status === 'published' && row.type !== 'home',
      run: async (rows, ctx) => {
        await ctx.updateMany(
          'cms',
          rows.map((r) => r.id),
          { status: 'draft' },
          'unpublish',
        );
        ctx.toast({ title: 'Moved to drafts' });
      },
    },
    {
      id: 'duplicate',
      label: 'Duplicate',
      icon: Copy,
      visible: (row) => row.type !== 'home',
      run: async ([row], ctx) => {
        const id = await ctx.create('cms', {
          ...row!,
          title: `${row!.title} (copy)`,
          slug: `${row!.slug}-copy`,
          status: 'draft',
          publishAt: '',
          sections: row!.sections.map((s) => ({
            ...s,
            id: `${s.id}-copy`,
            settings: { ...s.settings },
          })),
        });
        ctx.navigate(`/cms/${id}`);
      },
    },
  ],
  detail: {
    summary: (row) => [
      {
        label: 'Sections',
        value: formatNumber(row.sections.length),
        hint: `${row.sections.filter((s) => !s.visible).length} hidden`,
      },
      {
        label: row.status === 'scheduled' ? 'Goes live' : 'Published',
        value: row.publishAt ? formatDate(row.publishAt) : '—',
      },
      { label: 'Last edited', value: timeAgo(row.updatedAt), hint: `by ${row.author}` },
    ],
    tabs: [
      {
        id: 'builder',
        label: 'Builder',
        count: (row) => row.sections.length,
        render: (row) => <CmsBuilder page={row} />,
      },
    ],
  },
};
