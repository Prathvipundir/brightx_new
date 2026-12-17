import {
  Award,
  CheckCircle2,
  Coins,
  Crown,
  Flag,
  Gift,
  MessageSquareReply,
  MessageSquareText,
  Sparkles,
  Star,
  StickyNote,
  Users,
  XCircle,
} from 'lucide-react';
import { MiniTable } from '@/components/data/mini-table';
import { Badge, StatusBadge, Stars } from '@/components/ui/display';
import { statsFor } from '../derived';
import type { Customer, LoyaltyRule, LoyaltyTier, LoyaltyTransaction, Review } from '../types';
import { formatDate, formatMoney, formatNumber, sum, timeAgo } from '../utils';
import {
  dateCol,
  dateFilter,
  field,
  labelled,
  muted,
  nameCol,
  numberCol,
  opts,
  phoneRule,
  refOptions,
  RefLink,
  statusCol,
  statusFilter,
  textCol,
  uniqueIn,
} from './helpers';
import type { ActionCtx, Ctx, ResourceConfig } from './types';

export const SOURCES = {
  organic: 'Organic',
  instagram: 'Instagram',
  google: 'Google Ads',
  referral: 'Referral',
  marketplace: 'Marketplace',
} as const;
export const SEGMENTS = {
  new: 'New',
  regular: 'Regular',
  vip: 'VIP',
  'at-risk': 'At risk',
} as const;
export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Tamil Nadu',
  'Telangana',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

const tierName = (ctx: Ctx, id: string) => ctx.get('loyalty-tiers', id)?.name ?? '—';

/** Adds or removes loyalty points; the API writes the ledger entry and updates the balance. */
export async function adjustPoints(ctx: ActionCtx, customer: Customer, points: number, reason: string) {
  await ctx.api('/loyalty/adjustments', {
    method: 'POST',
    body: { customerId: customer.id, points, reason },
  });
  await ctx.refresh('customers', 'loyalty');
}

export const customersResource: ResourceConfig<Customer> = {
  key: 'customers',
  module: 'customers',
  singular: 'customer',
  plural: 'Customers',
  description:
    'Everyone who has an account or has ordered, with their value, loyalty status and history.',
  icon: Users,
  idPrefix: 'CUS',
  title: (row) => row.name,
  subtitle: (row) => `${row.email} · ${row.phone} · Customer since ${formatDate(row.createdAt)}`,
  status: (row) => row.status,
  searchText: (row) => `${row.name} ${row.email} ${row.phone} ${row.city} ${row.tags.join(' ')}`,
  defaultSort: { id: 'spent', desc: true },
  columns: [
    nameCol({ title: (row) => row.name, sub: (row) => row.email, avatar: true, width: 'min-w-60' }),
    textCol('city', 'Location', (row) => [row.city, row.state].filter(Boolean).join(', ')),
    {
      id: 'segment',
      header: 'Segment',
      sortValue: (row) => row.segment,
      cell: (row) => <StatusBadge value={row.segment} />,
    },
    {
      id: 'tier',
      header: 'Tier',
      sortValue: (row, ctx) => ctx.get('loyalty-tiers', row.tierId)?.minSpend ?? 0,
      csv: (row, ctx) => tierName(ctx, row.tierId),
      cell: (row, ctx) => <span className="text-fg-2">{tierName(ctx, row.tierId)}</span>,
    },
    numberCol('orders', 'Orders', (row) => row.ordersCount),
    {
      id: 'spent',
      header: 'Lifetime value',
      align: 'right',
      sortValue: (row) => row.totalSpent,
      cell: (row) => <span className="tabular font-medium">{formatMoney(row.totalSpent)}</span>,
    },
    {
      id: 'lastOrder',
      header: 'Last order',
      sortValue: (row, ctx) => statsFor(ctx.db, row.id).lastOrderAt,
      cell: (row, ctx) => {
        const at = statsFor(ctx.db, row.id).lastOrderAt;
        return at ? (
          <span className="text-fg-2 whitespace-nowrap">{timeAgo(at)}</span>
        ) : (
          muted('Never')
        );
      },
    },
    numberCol('points', 'Points', undefined, { defaultHidden: true }),
    textCol('source', 'Source', (row) => SOURCES[row.source], { defaultHidden: true }),
    dateCol('createdAt', 'Joined', { defaultHidden: true }),
    statusCol(),
  ],
  filters: [
    statusFilter(['active', 'blocked']),
    {
      id: 'segment',
      label: 'Segment',
      type: 'multi',
      options: labelled(SEGMENTS),
      value: (row) => row.segment,
    },
    {
      id: 'tier',
      label: 'Loyalty tier',
      type: 'multi',
      options: refOptions('loyalty-tiers', (t) => t.name),
      value: (row) => row.tierId,
    },
    {
      id: 'source',
      label: 'Acquired via',
      type: 'multi',
      options: labelled(SOURCES),
      value: (row) => row.source,
    },
    {
      id: 'spent',
      label: 'Lifetime value',
      type: 'range',
      prefix: '₹',
      value: (row) => row.totalSpent,
    },
    {
      id: 'marketingOptIn',
      label: 'Accepts marketing',
      type: 'boolean',
      value: (row) => row.marketingOptIn,
    },
    dateFilter('createdAt', 'Joined'),
  ],
  stats: (rows, ctx) => [
    {
      label: 'Customers',
      value: formatNumber(rows.length),
      hint: `${rows.filter((c) => c.marketingOptIn).length} accept marketing`,
    },
    {
      label: 'VIP',
      value: formatNumber(rows.filter((c) => c.segment === 'vip').length),
      tone: 'accent',
      filter: { segment: 'vip' },
    },
    {
      label: 'At risk',
      value: formatNumber(rows.filter((c) => c.segment === 'at-risk').length),
      tone: 'warning',
      hint: 'No order in 90+ days',
      filter: { segment: 'at-risk' },
    },
    {
      label: 'Average lifetime value',
      value: formatMoney(
        rows.length ? sum(rows, (c) => c.totalSpent) / rows.length : 0,
      ),
    },
  ],
  form: [
    {
      title: 'Contact',
      fields: [
        field('name', 'Full name', 'text', { required: true }),
        field('email', 'Email', 'email', {
          readOnly: true,
          hint: 'Customers change their sign-in email themselves.',
        }),
        field('phone', 'Mobile', 'tel', {
          validate: (v) => (v ? phoneRule(v) : undefined),
          placeholder: '+91 98xxx xxxxx',
        }),
        field('gender', 'Gender', 'select', {
          options: labelled({
            female: 'Female',
            male: 'Male',
            'non-binary': 'Non-binary',
            unspecified: 'Prefer not to say',
          }),
        }),
        field('birthday', 'Birthday', 'date', { hint: 'Used for the birthday bonus.' }),
      ],
    },
    {
      title: 'Marketing',
      fields: [
        field('marketingOptIn', 'Email newsletter', 'switch', { span: 'full' }),
        field('smsOptIn', 'SMS offers', 'switch', { span: 'full' }),
        field('whatsappOptIn', 'WhatsApp offers', 'switch', { span: 'full' }),
        field('source', 'Acquired via', 'select', {
          options: labelled(SOURCES),
          display: (v) => SOURCES[v as Customer['source']],
        }),
        field('tags', 'Tags', 'tags', {
          span: 'full',
          hint: 'e.g. wholesale, repeat-buyer',
        }),
      ],
    },
    {
      title: 'Account',
      aside: true,
      fields: [
        field('status', 'Status', 'select', { span: 'full', options: opts('active', 'blocked') }),
        field('segment', 'Segment', 'select', {
          span: 'full',
          options: labelled(SEGMENTS),
        }),
        field('tierId', 'Loyalty tier', 'select', {
          span: 'full',
          options: refOptions('loyalty-tiers', (t) => t.name),
          display: (v, _r, ctx) => tierName(ctx, String(v)),
        }),
      ],
    },
  ],
  // Customers create their own accounts at checkout or sign-up; they can't be deleted (tax records).
  canCreate: false,
  toggle: {
    field: 'status',
    on: 'active',
    off: 'blocked',
    deactivateLabel: 'Block',
    activateLabel: 'Unblock',
  },
  actions: [
    {
      id: 'note',
      label: 'Add note',
      icon: StickyNote,
      form: {
        title: (rows) => `Note on ${rows[0]!.name}`,
        description: 'Visible to staff only.',
        fields: [field('text', 'Note', 'textarea', { required: true, span: 'full', rows: 4 })],
        submitLabel: 'Save note',
      },
      run: async ([row], ctx, values) => {
        await ctx.api(`/customers/${row!.id}/notes`, { method: 'POST', body: { body: String(values.text) } });
        await ctx.reload('customers', row!.id);
        ctx.toast({ title: 'Note added' });
      },
    },
    {
      id: 'points',
      label: 'Adjust points',
      icon: Coins,
      form: {
        title: (rows) => `Adjust points for ${rows[0]!.name}`,
        description: (rows) => `Current balance: ${formatNumber(rows[0]!.points)} points.`,
        fields: [
          field('direction', 'Change', 'radio', {
            span: 'full',
            options: labelled({ add: 'Add points', remove: 'Remove points' }),
          }),
          field('points', 'Points', 'number', { required: true, min: 1, max: 100000 }),
          field('reason', 'Reason', 'text', {
            required: true,
            span: 'full',
            placeholder: 'e.g. Goodwill for delayed delivery',
          }),
        ],
        initial: () => ({ direction: 'add', points: 250, reason: '' }),
        submitLabel: 'Update balance',
      },
      run: async ([row], ctx, values) => {
        const points = Number(values.points) * (values.direction === 'remove' ? -1 : 1);
        if (points < 0 && -points > row!.points) {
          ctx.toast({
            title: 'Not enough points',
            description: `${row!.name} only has ${formatNumber(row!.points)} points.`,
            tone: 'error',
          });
          return;
        }
        await adjustPoints(ctx, row!, points, String(values.reason));
        ctx.toast({
          title: 'Points updated',
          description: `${points > 0 ? '+' : ''}${formatNumber(points)} points for ${row!.name}.`,
        });
      },
    },
    {
      id: 'segment-vip',
      label: 'Mark as VIP',
      icon: Crown,
      bulk: true,
      visible: (row) => row.segment !== 'vip',
      run: async (rows, ctx) => {
        await ctx.updateMany(
          'customers',
          rows.map((r) => r.id),
          { segment: 'vip' },
          'segment',
        );
        ctx.toast({ title: `${rows.length} customer${rows.length > 1 ? 's' : ''} marked as VIP` });
      },
    },
  ],
  detail: {},
};

/* --------------------------------- Loyalty ---------------------------------- */

const loyaltySiblings = [
  { key: 'loyalty', label: 'Points ledger' },
  { key: 'loyalty-tiers', label: 'Tiers' },
  { key: 'loyalty-rules', label: 'Earning rules' },
];

const TX_TYPES = {
  earn: 'Earned',
  redeem: 'Redeemed',
  adjust: 'Adjustment',
  expire: 'Expired',
  reverse: 'Reversed',
} as const;

export const loyaltyResource: ResourceConfig<LoyaltyTransaction> = {
  key: 'loyalty',
  module: 'loyalty',
  singular: 'points entry',
  plural: 'Loyalty',
  description: 'Every loyalty point earned, redeemed, adjusted or expired.',
  icon: Award,
  idPrefix: 'LT',
  siblings: loyaltySiblings,
  title: (row, ctx) =>
    `${row.points > 0 ? '+' : ''}${formatNumber(row.points)} points · ${ctx.get('customers', row.customerId)?.name ?? ''}`,
  subtitle: (row) => `${TX_TYPES[row.type]} · ${formatDate(row.createdAt, true)}`,
  searchText: (row, ctx) =>
    `${ctx.get('customers', row.customerId)?.name} ${row.reason} ${row.orderId}`,
  defaultSort: { id: 'createdAt', desc: true },
  columns: [
    dateCol('createdAt', 'Date', { time: true }),
    {
      id: 'customer',
      header: 'Customer',
      pinned: true,
      sortValue: (row, ctx) => ctx.get('customers', row.customerId)?.name ?? '',
      csv: (row, ctx) => ctx.get('customers', row.customerId)?.name ?? '',
      cell: (row, ctx) => (
        <RefLink href={`/customers/${row.customerId}`}>
          {ctx.get('customers', row.customerId)?.name}
        </RefLink>
      ),
    },
    {
      id: 'type',
      header: 'Type',
      sortValue: (row) => row.type,
      cell: (row) => (
        <Badge
          tone={
            row.type === 'earn'
              ? 'success'
              : row.type === 'redeem'
                ? 'accent'
                : row.type === 'expire'
                  ? 'neutral'
                  : 'info'
          }
        >
          {TX_TYPES[row.type]}
        </Badge>
      ),
    },
    {
      id: 'points',
      header: 'Points',
      align: 'right',
      sortValue: (row) => row.points,
      cell: (row) => (
        <span className={row.points > 0 ? 'tabular text-success font-medium' : 'tabular text-fg-2'}>
          {row.points > 0 ? '+' : '−'}
          {formatNumber(Math.abs(row.points))}
        </span>
      ),
    },
    textCol('reason', 'Reason'),
    {
      id: 'orderId',
      header: 'Order',
      sortValue: (row) => row.orderId,
      cell: (row) =>
        row.orderId ? <RefLink href={`/orders/${row.orderId}`}>{row.orderId}</RefLink> : muted('—'),
    },
  ],
  filters: [
    {
      id: 'type',
      label: 'Type',
      type: 'multi',
      options: labelled(TX_TYPES),
      value: (row) => row.type,
    },
    {
      id: 'tier',
      label: 'Customer tier',
      type: 'multi',
      options: refOptions('loyalty-tiers', (t) => t.name),
      value: (row, ctx) => ctx.get('customers', row.customerId)?.tierId ?? '',
    },
    { id: 'points', label: 'Points', type: 'range', value: (row) => row.points },
    dateFilter('createdAt', 'Date'),
  ],
  stats: (rows, ctx) => [
    {
      label: 'Points earned',
      value: formatNumber(
        sum(
          rows.filter((r) => r.type === 'earn'),
          (r) => r.points,
        ),
      ),
      filter: { type: 'earn' },
    },
    {
      label: 'Points redeemed',
      value: formatNumber(
        -sum(
          rows.filter((r) => r.type === 'redeem'),
          (r) => r.points,
        ),
      ),
      hint: `${formatMoney(
        -sum(
          rows.filter((r) => r.type === 'redeem'),
          (r) => r.points,
        ) / 4,
      )} in discounts`,
      filter: { type: 'redeem' },
    },
    {
      label: 'Outstanding balance',
      value: formatNumber(sum(ctx.db.customers, (c) => c.points)),
      hint: `${formatMoney(sum(ctx.db.customers, (c) => c.points) / 4)} liability`,
    },
    {
      label: 'Members',
      value: formatNumber(ctx.db.customers.filter((c) => c.points > 0).length),
      hint: 'with a points balance',
    },
  ],
  form: [
    {
      title: 'Manual adjustment',
      description: 'The customer’s balance updates immediately and the change is logged with your name.',
      fields: [
        field('customerId', 'Customer', 'select', {
          required: true,
          span: 'full',
          options: refOptions(
            'customers',
            (c) => `${c.name} · ${c.points} pts`,
            (c) => c.status === 'active',
          ),
          display: (v, _r, ctx) => ctx.get('customers', String(v))?.name,
        }),
        field('points', 'Points', 'number', {
          required: true,
          hint: 'Use a negative number to remove points.',
          validate: (v) => (!Number(v) ? 'Enter a non-zero number of points.' : undefined),
        }),
        field('reason', 'Reason', 'text', {
          required: true,
          span: 'full',
          placeholder: 'e.g. Goodwill for a delayed delivery',
        }),
      ],
    },
  ],
  defaults: () => ({ type: 'adjust', points: 100, reason: '' }),
  validate: (values, ctx) => {
    const customer = ctx.get('customers', String(values.customerId ?? ''));
    if (customer && Number(values.points) < 0 && -Number(values.points) > customer.points)
      return { points: `${customer.name} only has ${customer.points} points.` };
    return {};
  },
  prepare: (values) => ({ ...values, points: Number(values.points) }),
  afterCreate: async (_row, ctx) => {
    await ctx.refresh('customers');
  },
  canEdit: false,
  canDelete: 'Ledger entries can’t be changed. Add an opposite adjustment instead.',
  detail: {
    summary: (row, ctx) => {
      const customer = ctx.get('customers', row.customerId);
      return [
        {
          label: 'Points',
          value: `${row.points > 0 ? '+' : ''}${formatNumber(row.points)}`,
          hint: `Balance after: ${formatNumber(row.balanceAfter)}`,
        },
        {
          label: 'Customer balance now',
          value: formatNumber(customer?.points ?? 0),
          hint: tierName(ctx, customer?.tierId ?? ''),
        },
      ];
    },
  },
};

export const loyaltyTiersResource: ResourceConfig<LoyaltyTier> = {
  key: 'loyalty-tiers',
  module: 'loyalty',
  singular: 'tier',
  plural: 'Loyalty tiers',
  description: 'Loyalty membership levels: who qualifies and how fast they earn.',
  icon: Crown,
  idPrefix: 'TIER',
  siblings: loyaltySiblings,
  title: (row) => row.name,
  subtitle: (row) =>
    `From ${formatMoney(row.minSpend)} annual spend · ${row.earnRate} points per ₹100`,
  status: (row) => row.status,
  searchText: (row) => `${row.name} ${row.perks.join(' ')}`,
  defaultSort: { id: 'minSpend', desc: false },
  columns: [
    nameCol({ title: (row) => row.name, sub: (row) => `${row.perks.length} perks` }),
    {
      id: 'minSpend',
      header: 'Qualifies at',
      align: 'right',
      sortValue: (row) => row.minSpend,
      cell: (row) => (
        <span className="tabular">{row.minSpend ? formatMoney(row.minSpend) : 'Sign-up'}</span>
      ),
    },
    numberCol('earnRate', 'Points per ₹100'),
    numberCol('pointsExpiryMonths', 'Points expire after', undefined, { suffix: ' mo' }),
    numberCol(
      'members',
      'Members',
      (row, ctx) => ctx.db.customers.filter((c) => c.tierId === row.id).length,
    ),
    {
      id: 'perks',
      header: 'Perks',
      cell: (row) => (
        <span className="text-fg-2 block max-w-80 truncate">{row.perks.join(' · ')}</span>
      ),
    },
    statusCol(),
  ],
  filters: [statusFilter(['active', 'inactive'])],
  form: [
    {
      title: 'Tier',
      fields: [
        field('name', 'Name', 'text', {
          required: true,
          validate: uniqueIn('loyalty-tiers', 'name', 'A tier with this name exists.'),
        }),
        field('minSpend', 'Annual spend to qualify', 'currency', { required: true, min: 0 }),
        field('earnRate', 'Points per ₹100 spent', 'number', { required: true, min: 1, max: 50 }),
        field('pointsExpiryMonths', 'Points expire after', 'number', {
          suffix: 'months',
          min: 1,
          max: 60,
        }),
        field('perks', 'Perks', 'tags', {
          span: 'full',
          hint: 'One perk per entry, e.g. Free express shipping.',
        }),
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
  defaults: () => ({
    status: 'active',
    earnRate: 5,
    pointsExpiryMonths: 12,
    perks: [],
    minSpend: 0,
  }),
  prepare: (values) => ({
    ...values,
    minSpend: Number(values.minSpend),
    earnRate: Number(values.earnRate),
    pointsExpiryMonths: Number(values.pointsExpiryMonths),
  }),
  toggle: { field: 'status', on: 'active', off: 'inactive' },
  canDelete: (row, ctx) =>
    ctx.db.customers.some((c) => c.tierId === row.id)
      ? 'Members are in this tier. Deactivate it instead.'
      : true,
  detail: {
    summary: (row, ctx) => {
      const members = ctx.db.customers.filter((c) => c.tierId === row.id);
      return [
        { label: 'Members', value: formatNumber(members.length) },
        { label: 'Points held', value: formatNumber(sum(members, (c) => c.points)) },
        {
          label: 'Member spend',
          value: formatMoney(sum(members, (c) => c.totalSpent)),
        },
      ];
    },
    tabs: [
      {
        id: 'members',
        label: 'Members',
        count: (row, ctx) => ctx.db.customers.filter((c) => c.tierId === row.id).length,
        render: (row, ctx) => (
          <MiniTable
            rows={ctx.db.customers
              .filter((c) => c.tierId === row.id)
              .sort((a, b) => statsFor(ctx.db, b.id).spent - statsFor(ctx.db, a.id).spent)}
            href={(c) => `/customers/${c.id}`}
            max={15}
            columns={[
              { header: 'Customer', cell: (c) => <span className="font-medium">{c.name}</span> },
              { header: 'City', cell: (c) => c.city },
              { header: 'Points', align: 'right', cell: (c) => formatNumber(c.points) },
              {
                header: 'Spent',
                align: 'right',
                cell: (c) => formatMoney(statsFor(ctx.db, c.id).spent),
              },
            ]}
          />
        ),
      },
    ],
  },
};

const TRIGGERS = {
  order: 'Every order',
  signup: 'Account sign-up',
  birthday: 'Birthday',
  review: 'Product review',
  referral: 'Referral',
  anniversary: 'Membership anniversary',
} as const;

export const loyaltyRulesResource: ResourceConfig<LoyaltyRule> = {
  key: 'loyalty-rules',
  module: 'loyalty',
  singular: 'earning rule',
  plural: 'Earning rules',
  description: 'How members earn points, including limited-time multipliers.',
  icon: Sparkles,
  idPrefix: 'LR',
  siblings: loyaltySiblings,
  title: (row) => row.name,
  subtitle: (row) => TRIGGERS[row.trigger],
  status: (row) => row.status,
  searchText: (row) => `${row.name} ${row.description}`,
  defaultSort: { id: 'name', desc: false },
  columns: [
    nameCol({ title: (row) => row.name, sub: (row) => row.description }),
    textCol('trigger', 'Trigger', (row) => TRIGGERS[row.trigger]),
    {
      id: 'reward',
      header: 'Reward',
      align: 'right',
      sortValue: (row) => row.points * row.multiplier,
      cell: (row) => (
        <span className="tabular">
          {row.points ? `${formatNumber(row.points)} pts` : ''}
          {row.multiplier > 1 ? `${row.points ? ' · ' : ''}${row.multiplier}× points` : ''}
        </span>
      ),
    },
    {
      id: 'window',
      header: 'Runs',
      sortValue: (row) => row.startsAt,
      cell: (row) =>
        row.startsAt || row.endsAt ? (
          <span className="text-fg-2 whitespace-nowrap">
            {row.startsAt ? formatDate(row.startsAt) : 'Now'} –{' '}
            {row.endsAt ? formatDate(row.endsAt) : 'ongoing'}
          </span>
        ) : (
          muted('Always')
        ),
    },
    statusCol(),
  ],
  filters: [
    statusFilter(['active', 'inactive']),
    {
      id: 'trigger',
      label: 'Trigger',
      type: 'multi',
      options: labelled(TRIGGERS),
      value: (row) => row.trigger,
    },
  ],
  form: [
    {
      title: 'Rule',
      fields: [
        field('name', 'Name', 'text', { required: true, span: 'full' }),
        field('trigger', 'When', 'select', {
          required: true,
          options: labelled(TRIGGERS),
          display: (v) => TRIGGERS[v as LoyaltyRule['trigger']],
        }),
        field('points', 'Fixed points', 'number', { min: 0, hint: 'Awarded once per trigger.' }),
        field('multiplier', 'Points multiplier', 'number', {
          min: 1,
          max: 10,
          step: 0.5,
          visible: (v) => v.trigger === 'order',
          hint: '2 = double points on orders.',
        }),
        field('description', 'Description', 'textarea', { span: 'full', rows: 2 }),
      ],
    },
    {
      title: 'Schedule',
      aside: true,
      fields: [
        field('status', 'Status', 'select', { span: 'full', options: opts('active', 'inactive') }),
        field('startsAt', 'Starts', 'date', { span: 'full' }),
        field('endsAt', 'Ends', 'date', { span: 'full' }),
      ],
    },
  ],
  defaults: () => ({
    status: 'active',
    trigger: 'order',
    points: 0,
    multiplier: 1,
    startsAt: '',
    endsAt: '',
    description: '',
  }),
  prepare: (values) => ({
    ...values,
    points: Number(values.points),
    multiplier: Number(values.multiplier) || 1,
  }),
  validate: (values) => {
    if (!Number(values.points) && Number(values.multiplier) <= 1)
      return { points: 'Give either fixed points or a multiplier above 1.' };
    if (values.startsAt && values.endsAt && String(values.endsAt) < String(values.startsAt))
      return { endsAt: 'The end date is before the start date.' };
    return {};
  },
  toggle: { field: 'status', on: 'active', off: 'inactive' },
  canDelete: true,
};

/* --------------------------------- Reviews ---------------------------------- */

export const reviewsResource: ResourceConfig<Review> = {
  key: 'reviews',
  module: 'reviews',
  singular: 'review',
  plural: 'Reviews & ratings',
  description: 'Moderate product reviews and reply publicly as BrightX.',
  icon: Star,
  idPrefix: 'REV',
  title: (row) => row.title,
  subtitle: (row, ctx) =>
    `${row.authorName} on ${ctx.get('products', row.productId)?.name ?? 'a product'} · ${timeAgo(row.createdAt)}`,
  status: (row) => row.status,
  searchText: (row, ctx) =>
    `${row.title} ${row.body} ${ctx.get('products', row.productId)?.name} ${ctx.get('customers', row.customerId)?.name}`,
  defaultSort: { id: 'createdAt', desc: true },
  columns: [
    {
      id: 'rating',
      header: 'Rating',
      sortValue: (row) => row.rating,
      csv: (row) => row.rating,
      cell: (row) => <Stars rating={row.rating} />,
    },
    {
      id: 'review',
      header: 'Review',
      pinned: true,
      sortValue: (row) => row.title.toLowerCase(),
      csv: (row) => `${row.title}: ${row.body}`,
      cell: (row) => (
        <div className="max-w-md min-w-60">
          <p className="text-fg truncate font-medium">{row.title}</p>
          <p className="text-fg-3 truncate text-xs">{row.body}</p>
        </div>
      ),
    },
    {
      id: 'product',
      header: 'Product',
      sortValue: (row, ctx) => ctx.get('products', row.productId)?.name ?? '',
      csv: (row, ctx) => ctx.get('products', row.productId)?.name ?? '',
      cell: (row, ctx) => (
        <RefLink href={`/products/${row.productId}`}>
          {ctx.get('products', row.productId)?.name}
        </RefLink>
      ),
    },
    {
      id: 'customer',
      header: 'Customer',
      sortValue: (row, ctx) => ctx.get('customers', row.customerId)?.name ?? '',
      csv: (row, ctx) => ctx.get('customers', row.customerId)?.name ?? '',
      cell: (row, ctx) => (
        <span className="text-fg-2 whitespace-nowrap">
          {ctx.get('customers', row.customerId)?.name}
          {row.verifiedPurchase && (
            <CheckCircle2
              aria-label="Verified purchase"
              className="text-success ml-1 inline size-3.5"
            />
          )}
        </span>
      ),
    },
    {
      id: 'replied',
      header: 'Reply',
      sortValue: (row) => (row.reply ? 1 : 0),
      cell: (row) => (row.reply ? <Badge tone="info">Replied</Badge> : muted('—')),
    },
    numberCol('helpful', 'Helpful', undefined, { defaultHidden: true }),
    dateCol('createdAt', 'Posted', { relative: true }),
    statusCol(),
  ],
  filters: [
    statusFilter(['pending', 'approved', 'rejected', 'flagged']),
    {
      id: 'rating',
      label: 'Rating',
      type: 'multi',
      options: [5, 4, 3, 2, 1].map((n) => ({
        value: String(n),
        label: `${n} star${n > 1 ? 's' : ''}`,
      })),
      value: (row) => String(row.rating),
    },
    {
      id: 'product',
      label: 'Product',
      type: 'multi',
      options: refOptions(
        'products',
        (p) => p.name,
        (p) => p.reviewCount > 0,
      ),
      value: (row) => row.productId,
    },
    {
      id: 'verifiedPurchase',
      label: 'Verified purchase',
      type: 'boolean',
      value: (row) => row.verifiedPurchase,
    },
    { id: 'replied', label: 'Has reply', type: 'boolean', value: (row) => Boolean(row.reply) },
    dateFilter('createdAt', 'Posted'),
  ],
  stats: (rows) => [
    {
      label: 'Awaiting moderation',
      value: formatNumber(rows.filter((r) => r.status === 'pending').length),
      tone: 'warning',
      filter: { status: 'pending' },
    },
    {
      label: 'Flagged',
      value: formatNumber(rows.filter((r) => r.status === 'flagged').length),
      tone: 'danger',
      filter: { status: 'flagged' },
    },
    {
      label: 'Average rating',
      value: `★ ${(rows.length ? sum(rows, (r) => r.rating) / rows.length : 0).toFixed(2)}`,
      hint: `${formatNumber(rows.length)} reviews`,
    },
    {
      label: 'Critical (1–2★)',
      value: formatNumber(rows.filter((r) => r.rating <= 2).length),
      filter: { rating: '1,2' },
    },
  ],
  form: [
    {
      title: 'Review',
      description: 'Written by the customer. Reviews can’t be edited, only moderated and replied to.',
      fields: [
        field('productId', 'Product', 'select', {
          required: true,
          span: 'full',
          readOnly: (mode) => mode === 'edit',
          options: refOptions('products', (p) => p.name),
          display: (v, _r, ctx) => ctx.get('products', String(v))?.name,
        }),
        field('customerId', 'Customer', 'select', {
          required: true,
          span: 'full',
          readOnly: (mode) => mode === 'edit',
          options: refOptions('customers', (c) => `${c.name} · ${c.email}`),
          display: (v, _r, ctx) => ctx.get('customers', String(v))?.name,
        }),
        field('rating', 'Rating', 'select', {
          required: true,
          readOnly: true,
          options: [5, 4, 3, 2, 1].map((n) => ({ value: String(n), label: '★'.repeat(n) })),
          display: (v) => <Stars rating={Number(v)} />,
        }),
        field('title', 'Headline', 'text', { readOnly: true }),
        field('body', 'Review', 'textarea', { readOnly: true, span: 'full', rows: 4 }),
      ],
    },
    {
      title: 'Public reply',
      fields: [
        field('reply', 'Reply from BrightX', 'textarea', {
          span: 'full',
          rows: 3,
          hint: 'Shown under the review on the product page.',
        }),
      ],
    },
    {
      title: 'Moderation',
      aside: true,
      fields: [
        field('status', 'Status', 'select', {
          span: 'full',
          options: opts('pending', 'approved', 'rejected', 'flagged'),
        }),
        field('verifiedPurchase', 'Verified purchase', 'switch', { span: 'full', readOnly: true }),
      ],
    },
  ],
  defaults: () => ({
    status: 'approved',
    rating: 5,
    verifiedPurchase: false,
    helpful: 0,
    reply: '',
    repliedAt: '',
  }),
  prepare: (values, ctx, mode) => {
    const rating = Number(values.rating);
    const verifiedPurchase =
      mode === 'create'
        ? ctx.db.orders.some(
            (o) =>
              o.customerId === values.customerId &&
              o.status === 'delivered' &&
              o.lines.some((l) => l.productId === values.productId),
          )
        : values.verifiedPurchase;
    const before = mode === 'edit' ? ctx.get('reviews', String(values.id)) : undefined;
    return {
      ...values,
      rating,
      verifiedPurchase,
      repliedAt:
        values.reply && values.reply !== before?.reply
          ? new Date().toISOString()
          : values.repliedAt,
    };
  },
  canCreate: false,
  canDelete: true,
  actions: [
    {
      id: 'approve',
      label: 'Approve',
      icon: CheckCircle2,
      primary: true,
      bulk: true,
      visible: (row) => row.status !== 'approved',
      run: async (rows, ctx) => {
        await ctx.updateMany(
          'reviews',
          rows.map((r) => r.id),
          { status: 'approved' },
          'approve',
        );
        ctx.toast({ title: `${rows.length} review${rows.length > 1 ? 's' : ''} published` });
      },
    },
    {
      id: 'reject',
      label: 'Reject',
      icon: XCircle,
      bulk: true,
      visible: (row) => row.status !== 'rejected',
      run: async (rows, ctx) => {
        await ctx.updateMany(
          'reviews',
          rows.map((r) => r.id),
          { status: 'rejected' },
          'reject',
        );
        ctx.toast({ title: `${rows.length} review${rows.length > 1 ? 's' : ''} rejected` });
      },
    },
    {
      id: 'flag',
      label: 'Flag for follow-up',
      icon: Flag,
      visible: (row) => row.status !== 'flagged',
      run: async ([row], ctx) => {
        await ctx.update('reviews', row!.id, { status: 'flagged' });
        ctx.toast({ title: 'Review flagged' });
      },
    },
    {
      id: 'reply',
      label: 'Reply',
      icon: MessageSquareReply,
      primary: true,
      form: {
        title: (rows) => (rows[0]!.reply ? 'Edit public reply' : 'Reply publicly'),
        description: (rows, ctx) =>
          `To ${rows[0]!.authorName}: “${rows[0]!.title}”`,
        fields: [field('reply', 'Reply', 'textarea', { required: true, span: 'full', rows: 5 })],
        initial: (rows, ctx) => ({
          reply:
            rows[0]!.reply ||
            `Hi ${rows[0]!.authorName.split(' ')[0]}, thank you for taking the time to share this. `,
        }),
        submitLabel: 'Post reply',
      },
      run: async ([row], ctx, values) => {
        await ctx.update(
          'reviews',
          row!.id,
          {
            reply: String(values.reply),
            repliedAt: new Date().toISOString(),
            status: row!.status === 'pending' ? 'approved' : row!.status,
          },
          { action: 'reply' },
        );
        ctx.toast({ title: 'Reply posted' });
      },
    },
    {
      id: 'reward',
      label: 'Thank with points',
      icon: Gift,
      visible: (row) => row.status === 'approved',
      confirm: {
        title: 'Award 100 points?',
        description:
          'Adds 100 loyalty points to the reviewer’s balance as thanks for a detailed review.',
        confirmLabel: 'Award points',
      },
      run: async ([row], ctx) => {
        const customer = ctx.get('customers', row!.customerId);
        if (!customer) return;
        await adjustPoints(ctx, customer, 100, `Review reward: ${row!.title}`);
        ctx.toast({ title: '100 points awarded', description: customer.name });
      },
    },
  ],
  detail: {
    summary: (row, ctx) => {
      const product = ctx.get('products', row.productId);
      return [
        {
          label: 'Rating',
          value: <Stars rating={row.rating} />,
          hint: `${row.helpful} found this helpful`,
        },
        {
          label: 'Product rating',
          value: `★ ${product?.rating.toFixed(1) ?? '—'}`,
          hint: `${product?.reviewCount ?? 0} reviews`,
        },
        { label: 'Purchase', value: row.verifiedPurchase ? 'Verified' : 'Not verified' },
      ];
    },
    tabs: [
      {
        id: 'content',
        label: 'Review',
        render: (row, ctx) => (
          <div className="space-y-5 p-5">
            <div>
              <Stars rating={row.rating} />
              <h3 className="text-fg mt-2 text-base font-semibold">{row.title}</h3>
              <p className="text-fg-2 mt-1.5 leading-relaxed whitespace-pre-line">{row.body}</p>
              <p className="text-fg-3 mt-3 text-xs">
                {ctx.get('customers', row.customerId)?.name} · {formatDate(row.createdAt, true)}
              </p>
            </div>
            {row.reply ? (
              <div className="border-accent bg-accent-soft/40 rounded-r-lg border-l-2 px-4 py-3">
                <p className="text-fg-3 flex items-center gap-1.5 text-xs font-medium">
                  <MessageSquareText className="size-3.5" /> Reply from BrightX ·{' '}
                  {row.repliedAt ? timeAgo(row.repliedAt) : ''}
                </p>
                <p className="text-fg-2 mt-1.5 whitespace-pre-line">{row.reply}</p>
              </div>
            ) : (
              <p className="text-fg-3 text-sm">No reply yet.</p>
            )}
          </div>
        ),
      },
      {
        id: 'others',
        label: 'Other reviews by this customer',
        count: (row, ctx) =>
          ctx.db.reviews.filter((r) => r.customerId === row.customerId && r.id !== row.id).length,
        render: (row, ctx) => (
          <MiniTable
            rows={ctx.db.reviews.filter((r) => r.customerId === row.customerId && r.id !== row.id)}
            href={(r) => `/reviews/${r.id}`}
            empty="This is their only review."
            columns={[
              { header: 'Rating', cell: (r) => <Stars rating={r.rating} /> },
              { header: 'Headline', cell: (r) => <span className="font-medium">{r.title}</span> },
              { header: 'Product', cell: (r) => ctx.get('products', r.productId)?.name },
              { header: 'Status', cell: (r) => <StatusBadge value={r.status} /> },
            ]}
          />
        ),
      },
    ],
  },
};
