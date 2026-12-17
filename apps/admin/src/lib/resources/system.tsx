import {
  BellRing,
  History,
  KeyRound,
  PlugZap,
  ShieldCheck,
  ShieldOff,
  Truck,
  UserCheck,
  UserCog,
} from 'lucide-react';
import { MiniTable } from '@/components/data/mini-table';
import { PermissionMatrix } from '@/components/modules/permission-matrix';
import { IntegrationSettings } from '@/components/modules/integration-settings';
import { TemplatePreview } from '@/components/modules/template-preview';
import { Badge, Meter, StatusBadge } from '@/components/ui/display';
import type { AdminUser, AuditLog, Integration, NotificationTemplate, Role, ShippingCarrier } from '../types';
import { useAdmin } from '../store';
import {
  formatDate,
  formatMoney,
  formatNumber,
  sum,
  timeAgo,
  titleCase,
} from '../utils';
import {
  dateCol,
  dateFilter,
  emailRule,
  field,
  labelled,
  mono,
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
  updatedCol,
  urlRule,
} from './helpers';
import type { ResourceConfig } from './types';

const currentUserId = () => useAdmin.getState().session?.user.id ?? '';

/* ------------------------------- Integrations ------------------------------- */

const integrationSiblings = [
  { key: 'integrations', label: 'Integrations' },
  { key: 'shipping-carriers', label: 'Shipping carriers' },
];

const INTEGRATION_CATEGORIES: Record<string, string> = {
  payments: 'Payments',
  shipping: 'Shipping',
  erp: 'ERP / inventory',
  accounting: 'Accounting',
  analytics: 'Analytics',
  seo: 'SEO',
  marketing: 'Marketing',
  messaging: 'Messaging',
};

export const integrationsResource: ResourceConfig<Integration> = {
  key: 'integrations',
  module: 'integrations',
  singular: 'integration',
  plural: 'Integrations',
  description:
    'Payment, shipping, messaging, analytics and ERP connections. Each one stays off until its credentials pass a test.',
  icon: PlugZap,
  idPrefix: 'INT',
  siblings: integrationSiblings,
  title: (row) => row.name,
  subtitle: (row) =>
    `${INTEGRATION_CATEGORIES[row.category] ?? row.category} · ${row.mode === 'live' ? 'Live' : 'Sandbox'} · ${row.enabled ? 'Enabled' : 'Off'}`,
  status: (row) => row.status,
  searchText: (row) => `${row.name} ${row.category} ${row.description}`,
  defaultSort: { id: 'name', desc: false },
  columns: [
    nameCol({ title: (row) => row.name, sub: (row) => INTEGRATION_CATEGORIES[row.category] ?? row.category }),
    {
      id: 'enabled',
      header: 'Enabled',
      sortValue: (row) => (row.enabled ? 1 : 0),
      cell: (row) => (row.enabled ? <Badge tone="success">On</Badge> : muted('Off')),
    },
    textCol('mode', 'Mode', (row) => (row.mode === 'live' ? 'Live' : 'Sandbox')),
    dateCol('lastTestedAt', 'Last tested', { relative: true }),
    dateCol('lastSyncAt', 'Last sync', { relative: true, defaultHidden: true }),
    statusCol(),
  ],
  filters: [
    statusFilter(['not-configured', 'configured', 'connected', 'error', 'disabled']),
    {
      id: 'category',
      label: 'Category',
      type: 'multi',
      options: labelled(INTEGRATION_CATEGORIES),
      value: (row) => row.category,
    },
  ],
  stats: (rows) => [
    {
      label: 'Connected',
      value: formatNumber(rows.filter((r) => r.status === 'connected').length),
      tone: 'success',
      filter: { status: 'connected' },
    },
    {
      label: 'Errors',
      value: formatNumber(rows.filter((r) => r.status === 'error').length),
      tone: 'danger',
      filter: { status: 'error' },
    },
    {
      label: 'Not set up',
      value: formatNumber(rows.filter((r) => r.status === 'not-configured').length),
      filter: { status: 'not-configured' },
    },
  ],
  canCreate: false,
  canEdit: false,
  canDelete: false,
  detail: {
    hideDetails: true,
    tabs: [
      {
        id: 'settings',
        label: 'Settings',
        render: (row) => <IntegrationSettings key={row.updatedAt} row={row} />,
      },
    ],
  },
};

/* ----------------------------- Shipping carriers ---------------------------- */

const SERVICES = { surface: 'Surface', express: 'Express', 'same-day': 'Same day' } as const;

export const carriersResource: ResourceConfig<ShippingCarrier> = {
  key: 'shipping-carriers',
  module: 'integrations',
  singular: 'carrier',
  plural: 'Shipping carriers',
  description: 'Couriers you ship with, their rate cards, COD support and tracking links.',
  icon: Truck,
  idPrefix: 'CAR',
  siblings: integrationSiblings,
  title: (row) => row.name,
  subtitle: (row) =>
    `${row.code} · ${row.services.map((s) => SERVICES[s as keyof typeof SERVICES] ?? s).join(', ')}`,
  status: (row) => row.status,
  searchText: (row) => `${row.name} ${row.code}`,
  defaultSort: { id: 'priority', desc: false },
  columns: [
    nameCol({ title: (row) => row.name, sub: (row) => row.code }),
    numberCol('priority', 'Priority'),
    {
      id: 'services',
      header: 'Services',
      cell: (row) => (
        <span className="text-fg-2">
          {row.services.map((s) => SERVICES[s as keyof typeof SERVICES] ?? s).join(', ')}
        </span>
      ),
    },
    {
      id: 'rate',
      header: 'Rate (first 500 g)',
      align: 'right',
      sortValue: (row) => row.baseRate,
      cell: (row) => (
        <span className="tabular">
          {formatMoney(row.baseRate)}{' '}
          <span className="text-fg-3">+{formatMoney(row.ratePer500g)}</span>
        </span>
      ),
    },
    {
      id: 'cod',
      header: 'COD',
      sortValue: (row) => (row.codSupported ? 1 : 0),
      cell: (row) =>
        row.codSupported ? (
          <span className="text-fg-2">{formatMoney(row.codFee)} fee</span>
        ) : (
          muted('No')
        ),
    },
    numberCol(
      'shipments',
      'Shipments',
      (row, ctx) => ctx.db.shipments.filter((s) => s.carrierId === row.id).length,
    ),
    statusCol(),
  ],
  filters: [
    statusFilter(['enabled', 'disabled']),
    {
      id: 'codSupported',
      label: 'Supports COD',
      type: 'boolean',
      value: (row) => row.codSupported,
    },
    {
      id: 'service',
      label: 'Service',
      type: 'multi',
      options: labelled(SERVICES),
      value: (row) => row.services,
    },
  ],
  form: [
    {
      title: 'Carrier',
      fields: [
        field('name', 'Name', 'text', { required: true }),
        field('code', 'Code', 'text', {
          required: true,
          validate: uniqueIn('shipping-carriers', 'code', 'Code already used.'),
          display: (v) => mono(String(v)),
        }),
        field('services', 'Services', 'multiselect', {
          span: 'full',
          required: true,
          options: labelled(SERVICES),
          display: (v) =>
            (v as string[]).map((s) => SERVICES[s as keyof typeof SERVICES]).join(', '),
        }),
        field('maxWeightKg', 'Max parcel weight', 'number', { suffix: 'kg', min: 1 }),
      ],
    },
    {
      title: 'Rate card',
      description: 'Used to estimate label costs and choose the cheapest eligible carrier.',
      fields: [
        field('baseRate', 'First 500 g', 'currency', { required: true, min: 0 }),
        field('ratePer500g', 'Each extra 500 g', 'currency', { required: true, min: 0 }),
        field('codSupported', 'Supports cash on delivery', 'switch'),
        field('codFee', 'COD fee', 'currency', { min: 0, visible: (v) => Boolean(v.codSupported) }),
      ],
    },
    {
      title: 'Tracking',
      fields: [
        field('trackingUrl', 'Tracking page URL', 'url', {
          span: 'full',
          placeholder: 'https://courier.example/track?awb={awb}',
          hint: 'Customers get this link with {awb} replaced by the AWB. Automated booking is set up under Integrations (Shiprocket).',
          validate: (v) => (v ? urlRule(String(v).replace('{awb}', 'AWB')) : undefined),
        }),
      ],
    },
    {
      title: 'Allocation',
      aside: true,
      fields: [
        field('status', 'Status', 'select', { span: 'full', options: opts('enabled', 'disabled') }),
        field('priority', 'Priority', 'number', {
          span: 'full',
          min: 1,
          hint: '1 = preferred when rates are equal.',
        }),
      ],
    },
  ],
  defaults: (ctx) => ({
    services: ['surface'],
    codSupported: true,
    codFee: 30,
    maxWeightKg: 25,
    baseRate: 50,
    ratePer500g: 20,
    status: 'disabled',
    priority: ctx.db['shipping-carriers'].length + 1,
    trackingUrl: '',
  }),
  prepare: (values) =>
    Object.fromEntries(
      Object.entries(values).map(([k, v]) => [
        k,
        ['baseRate', 'ratePer500g', 'codFee', 'maxWeightKg', 'priority'].includes(k)
          ? Number(v)
          : v,
      ]),
    ),
  toggle: {
    field: 'status',
    on: 'enabled',
    off: 'disabled',
    deactivateLabel: 'Disable',
    activateLabel: 'Enable',
  },
  canDelete: (row, ctx) =>
    ctx.db.shipments.some((s) => s.carrierId === row.id)
      ? 'Shipments were booked with this carrier. Disable it instead.'
      : true,
  actions: [
    {
      id: 'quote',
      label: 'Rate calculator',
      icon: Truck,
      form: {
        title: (rows) => `${rows[0]!.name} rate calculator`,
        fields: [
          field('weight', 'Weight', 'number', { required: true, min: 1, suffix: 'g' }),
          field('cod', 'Cash on delivery', 'switch'),
        ],
        initial: () => ({ weight: 1200, cod: false }),
        submitLabel: 'Calculate',
      },
      run: ([row], ctx, values) => {
        const slabs = Math.max(1, Math.ceil(Number(values.weight) / 500));
        const price =
          row!.baseRate +
          (slabs - 1) * row!.ratePer500g +
          (values.cod && row!.codSupported ? row!.codFee : 0);
        ctx.toast({
          title: `${formatMoney(price)} + GST`,
          description: `${slabs} × 500 g slab${slabs > 1 ? 's' : ''}${values.cod ? (row!.codSupported ? ', including COD fee' : '. COD isn’t supported') : ''}.`,
          tone: 'info',
        });
      },
    },
  ],
  detail: {
    summary: (row, ctx) => {
      const shipments = ctx.db.shipments.filter((s) => s.carrierId === row.id);
      return [
        {
          label: 'Shipments',
          value: formatNumber(shipments.length),
          hint: `${shipments.filter((s) => s.status === 'in-transit' || s.status === 'out-for-delivery').length} in transit`,
        },
        {
          label: 'Spend',
          value: formatMoney(sum(shipments, (s) => s.cost)),
          hint: shipments.length
            ? `${formatMoney(sum(shipments, (s) => s.cost) / shipments.length)} per shipment`
            : undefined,
        },
        {
          label: 'Exceptions',
          value: formatNumber(
            shipments.filter((s) => s.status === 'exception' || s.status === 'rto').length,
          ),
        },
      ];
    },
    tabs: [
      {
        id: 'shipments',
        label: 'Shipments',
        count: (row, ctx) => ctx.db.shipments.filter((s) => s.carrierId === row.id).length,
        render: (row, ctx) => (
          <MiniTable
            rows={ctx.db.shipments.filter((s) => s.carrierId === row.id)}
            href={(s) => `/shipments/${s.id}`}
            max={15}
            columns={[
              { header: 'AWB', cell: (s) => mono(s.awb) },
              { header: 'Order', cell: (s) => s.orderNumber },
              { header: 'Booked', cell: (s) => formatDate(s.createdAt) },
              { header: 'Cost', align: 'right', cell: (s) => formatMoney(s.cost) },
              { header: 'Status', cell: (s) => <StatusBadge value={s.status} /> },
            ]}
          />
        ),
      },
    ],
  },
};

/* --------------------------- Notification templates ------------------------- */

export const TEMPLATE_CHANNELS = {
  email: 'Email',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  push: 'Push',
  'in-app': 'In-app',
} as const;

export const templatesResource: ResourceConfig<NotificationTemplate> = {
  key: 'notification-templates',
  module: 'notifications',
  singular: 'template',
  plural: 'Notification templates',
  description: 'Messages customers receive when orders, shipments, returns and refunds change.',
  icon: BellRing,
  idPrefix: 'TPL',
  title: (row) => `${row.name} · ${TEMPLATE_CHANNELS[row.channel]}`,
  subtitle: (row) => `Event ${row.event} · ${row.locale}`,
  status: (row) => row.status,
  searchText: (row) => `${row.name} ${row.event} ${row.subject} ${row.body}`,
  defaultSort: { id: 'event', desc: false },
  columns: [
    nameCol({ title: (row) => row.name, sub: (row) => row.subject || row.body.slice(0, 60) }),
    {
      id: 'channel',
      header: 'Channel',
      sortValue: (row) => row.channel,
      cell: (row) => <Badge>{TEMPLATE_CHANNELS[row.channel]}</Badge>,
    },
    {
      id: 'event',
      header: 'Trigger',
      sortValue: (row) => row.event,
      cell: (row) => mono(row.event),
    },
    textCol('locale', 'Language', (row) => (row.locale === 'hi-IN' ? 'Hindi' : 'English')),
    statusCol(),
    updatedCol(),
  ],
  filters: [
    statusFilter(['active', 'inactive']),
    {
      id: 'channel',
      label: 'Channel',
      type: 'multi',
      options: labelled(TEMPLATE_CHANNELS),
      value: (row) => row.channel,
    },
    {
      id: 'event',
      label: 'Trigger',
      type: 'multi',
      options: (ctx) =>
        [...new Set(ctx.db['notification-templates'].map((t) => t.event))]
          .sort()
          .map((e) => ({ value: e, label: e })),
      value: (row) => row.event,
    },
  ],
  form: [
    {
      title: 'Template',
      fields: [
        field('name', 'Name', 'text', { required: true }),
        field('event', 'Trigger event', 'select', {
          required: true,
          options: (ctx) =>
            [...new Set(ctx.db['notification-templates'].map((t) => t.event))]
              .sort()
              .map((e) => ({ value: e, label: e })),
          display: (v) => mono(String(v)),
        }),
        field('channel', 'Channel', 'select', {
          required: true,
          options: labelled(TEMPLATE_CHANNELS),
          display: (v) => TEMPLATE_CHANNELS[v as NotificationTemplate['channel']],
        }),
        field('locale', 'Language', 'select', {
          options: labelled({ 'en-IN': 'English (India)', 'hi-IN': 'Hindi' }),
        }),
      ],
    },
    {
      title: 'Content',
      description: 'Insert variables with double braces, e.g. {{name}} or {{storeName}}. Check an existing template for the variables its event provides.',
      fields: [
        field('subject', 'Subject / title', 'text', {
          span: 'full',
          visible: (v) => v.channel === 'email' || v.channel === 'push',
          required: true,
        }),
        field('body', 'Message', 'code', {
          span: 'full',
          rows: 9,
          required: true,
          validate: (v, values) =>
            values.channel === 'sms' && String(v ?? '').length > 160
              ? `SMS is limited to 160 characters (now ${String(v).length}).`
              : undefined,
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
    channel: 'email',
    locale: 'en-IN',
    status: 'active',
    subject: '',
    body: 'Hi {{name}},\n\n',
  }),
  validate: (values, ctx, mode, id) => {
    const clash = ctx.db['notification-templates'].find(
      (t) =>
        t.id !== id &&
        t.event === values.event &&
        t.channel === values.channel &&
        t.locale === values.locale &&
        t.status === 'active',
    );
    void mode;
    return clash && values.status === 'active'
      ? { event: `“${clash.name}” is already active for this event, channel and language.` }
      : {};
  },
  toggle: { field: 'status', on: 'active', off: 'inactive' },
  canDelete: true,
  detail: {
    summary: (row) => [
      {
        label: 'Length',
        value: `${row.body.length} chars`,
        hint:
          row.channel === 'sms' ? `${Math.ceil(row.body.length / 160)} SMS segment(s)` : undefined,
      },
      {
        label: 'Variables',
        value: formatNumber(new Set(row.body.match(/\{\{\w+\}\}/g) ?? []).size),
      },
    ],
    tabs: [
      { id: 'preview', label: 'Preview', render: (row) => <TemplatePreview template={row} /> },
    ],
  },
};

/* ------------------------------ Users & roles ------------------------------- */

const teamSiblings = [
  { key: 'users', label: 'Team members' },
  { key: 'roles', label: 'Roles & permissions' },
];

export const usersResource: ResourceConfig<AdminUser> = {
  key: 'users',
  module: 'users',
  singular: 'team member',
  plural: 'Users & roles',
  description: 'Who can sign in to the admin, their role, and security status.',
  icon: UserCog,
  idPrefix: 'USR',
  siblings: teamSiblings,
  title: (row) => row.name,
  subtitle: (row, ctx) =>
    `${ctx.get('roles', row.roleId)?.name ?? ''} · ${row.department} · ${row.email}`,
  status: (row) => row.status,
  searchText: (row) => `${row.name} ${row.email} ${row.department}`,
  defaultSort: { id: 'name', desc: false },
  columns: [
    nameCol({ title: (row) => row.name, sub: (row) => row.email, avatar: true }),
    {
      id: 'role',
      header: 'Role',
      sortValue: (row, ctx) => ctx.get('roles', row.roleId)?.name ?? '',
      csv: (row, ctx) => ctx.get('roles', row.roleId)?.name ?? '',
      cell: (row, ctx) => (
        <RefLink href={`/roles/${row.roleId}`}>{ctx.get('roles', row.roleId)?.name}</RefLink>
      ),
    },
    textCol('department', 'Team'),
    {
      id: 'twoFactor',
      header: '2FA',
      sortValue: (row) => (row.twoFactor ? 1 : 0),
      cell: (row) =>
        row.twoFactor ? (
          <span className="text-success inline-flex items-center gap-1">
            <ShieldCheck className="size-3.5" />
            On
          </span>
        ) : (
          <span className="text-warning inline-flex items-center gap-1">
            <ShieldOff className="size-3.5" />
            Off
          </span>
        ),
    },
    {
      id: 'lastActiveAt',
      header: 'Last active',
      sortValue: (row) => row.lastActiveAt,
      cell: (row) =>
        row.lastActiveAt ? (
          <span className="text-fg-2 whitespace-nowrap">{timeAgo(row.lastActiveAt)}</span>
        ) : (
          muted('Never')
        ),
    },
    statusCol(),
  ],
  filters: [
    statusFilter(['active', 'invited', 'suspended']),
    {
      id: 'role',
      label: 'Role',
      type: 'multi',
      options: refOptions('roles', (r) => r.name),
      value: (row) => row.roleId,
    },
    { id: 'twoFactor', label: '2FA enabled', type: 'boolean', value: (row) => row.twoFactor },
  ],
  stats: (rows) => [
    {
      label: 'Team members',
      value: formatNumber(rows.filter((u) => u.status === 'active').length),
      hint: 'active',
    },
    {
      label: 'Pending invites',
      value: formatNumber(rows.filter((u) => u.status === 'invited').length),
      filter: { status: 'invited' },
    },
    {
      label: 'Without 2FA',
      value: formatNumber(rows.filter((u) => !u.twoFactor && u.status === 'active').length),
      tone: 'warning',
      filter: { twoFactor: 'false', status: 'active' },
    },
  ],
  form: [
    {
      title: 'Profile',
      fields: [
        field('name', 'Full name', 'text', { required: true }),
        field('email', 'Work email', 'email', {
          required: true,
          validate: (v, values, ctx) =>
            emailRule(v) ??
            uniqueIn('users', 'email', 'Someone on the team already uses this email.')(
              v,
              values,
              ctx,
            ),
        }),
        field('phone', 'Mobile', 'tel', { validate: phoneRule }),
        field('department', 'Team', 'text'),
      ],
    },
    {
      title: 'Access',
      aside: true,
      fields: [
        field('roleId', 'Role', 'select', {
          required: true,
          span: 'full',
          options: refOptions('roles', (r) => r.name),
          display: (v, _r, ctx) => ctx.get('roles', String(v))?.name,
          hint: 'Controls which modules they can see and change.',
        }),
        field('status', 'Status', 'select', {
          span: 'full',
          options: opts('active', 'invited', 'suspended'),
          readOnly: (mode) => mode === 'create',
        }),
      ],
    },
  ],
  defaults: (ctx) => ({
    roleId: ctx.db.roles.find((r) => !r.system)?.id ?? '',
    status: 'invited',
    twoFactor: false,
    lastActiveAt: '',
    department: '',
    phone: '',
  }),
  validate: (values, ctx, mode, id) =>
    mode === 'edit' && id === currentUserId() && values.roleId !== ctx.get('users', id)?.roleId
      ? { roleId: 'You can’t change your own role.' }
      : {},
  afterCreate: (row, ctx) => {
    const password = (row as AdminUser & { temporaryPassword?: string }).temporaryPassword;
    ctx.toast({
      title: 'Team member added',
      description: password
        ? `Temporary password for ${row.email}: ${password}. Share it securely; it is shown only once.`
        : row.email,
      duration: password ? 60_000 : undefined,
    });
  },
  toggle: {
    field: 'status',
    on: 'active',
    off: 'suspended',
    deactivateLabel: 'Suspend',
    activateLabel: 'Reactivate',
  },
  canDelete: (row) =>
    row.id === currentUserId()
      ? 'You can’t delete your own account.'
      : row.status !== 'invited'
        ? 'Suspend team members instead so their activity history is kept.'
        : true,
  actions: [
    {
      id: 'reset',
      label: 'Reset password',
      icon: KeyRound,
      visible: (row) => row.id !== currentUserId(),
      confirm: {
        title: (rows) => `Reset the password for ${rows[0]!.name}?`,
        description:
          'A temporary password is generated and shown once, and they are signed out everywhere.',
        confirmLabel: 'Reset password',
      },
      run: async ([row], ctx) => {
        const result = await ctx.api<{ temporaryPassword: string }>(`/users/${row!.id}/reset-password`, {
          method: 'POST',
        });
        ctx.toast({
          title: 'Password reset',
          description: `Temporary password for ${row!.email}: ${result.temporaryPassword}. Share it securely; it is shown only once.`,
          duration: 60_000,
        });
      },
    },
    {
      id: 'reset-2fa',
      label: 'Reset two-factor',
      icon: ShieldOff,
      visible: (row) => row.twoFactor,
      confirm: {
        title: (rows) => `Reset 2FA for ${rows[0]!.name}?`,
        description: 'They will have to set up an authenticator app at their next sign-in.',
        confirmLabel: 'Reset 2FA',
      },
      run: async ([row], ctx) => {
        await ctx.update('users', row!.id, { twoFactor: false }, { action: '2fa-reset' });
        ctx.toast({ title: 'Two-factor reset' });
      },
    },
    {
      id: 'change-role',
      label: 'Change role',
      icon: UserCheck,
      bulk: true,
      visible: (row) => row.id !== currentUserId(),
      form: {
        title: (rows) =>
          `Change role for ${rows.length === 1 ? rows[0]!.name : `${rows.length} members`}`,
        fields: [
          field('roleId', 'New role', 'select', {
            required: true,
            span: 'full',
            options: refOptions('roles', (r) => r.name),
          }),
        ],
        initial: (rows) => ({ roleId: rows[0]!.roleId }),
        submitLabel: 'Change role',
      },
      run: async (rows, ctx, values) => {
        const targets = rows.filter((r) => r.id !== currentUserId());
        await ctx.updateMany(
          'users',
          targets.map((r) => r.id),
          { roleId: String(values.roleId) },
          'role',
        );
        ctx.toast({
          title: 'Role updated',
          description: `${targets.length} member${targets.length > 1 ? 's are' : ' is'} now ${ctx.get('roles', String(values.roleId))?.name}.`,
        });
      },
    },
  ],
  detail: {
    summary: (row, ctx) => {
      const logs = ctx.db['audit-logs'].filter((l) => l.actorId === row.id);
      return [
        { label: 'Role', value: ctx.get('roles', row.roleId)?.name ?? '—' },
        { label: 'Two-factor', value: row.twoFactor ? 'Enabled' : 'Not set up' },
        {
          label: 'Actions logged',
          value: formatNumber(logs.length),
          hint: logs[0] ? `latest ${timeAgo(logs[0].createdAt)}` : undefined,
        },
      ];
    },
    tabs: [
      {
        id: 'actions',
        label: 'Their activity',
        render: (row, ctx) => (
          <MiniTable
            rows={ctx.db['audit-logs'].filter((l) => l.actorId === row.id)}
            href={(l) => `/audit-logs/${l.id}`}
            max={15}
            empty="No recorded activity."
            columns={[
              {
                header: 'When',
                cell: (l) => (
                  <span className="whitespace-nowrap">{formatDate(l.createdAt, true)}</span>
                ),
              },
              { header: 'Action', cell: (l) => <Badge>{titleCase(l.action)}</Badge> },
              {
                header: 'Record',
                cell: (l) => `${titleCase(l.resource.replace(/-/g, ' '))} · ${l.recordLabel}`,
              },
            ]}
          />
        ),
      },
    ],
  },
};

export const rolesResource: ResourceConfig<Role> = {
  key: 'roles',
  module: 'users',
  singular: 'role',
  plural: 'Roles & permissions',
  description: 'Permission sets assigned to team members.',
  icon: ShieldCheck,
  idPrefix: 'ROLE',
  siblings: teamSiblings,
  title: (row) => row.name,
  subtitle: (row) => row.description,
  searchText: (row) => `${row.name} ${row.description}`,
  defaultSort: { id: 'members', desc: true },
  columns: [
    nameCol({ title: (row) => row.name, sub: (row) => row.description, width: 'min-w-72' }),
    numberCol(
      'members',
      'Members',
      (row, ctx) => ctx.db.users.filter((u) => u.roleId === row.id).length,
    ),
    {
      id: 'coverage',
      header: 'Access',
      sortValue: (row) => sum(Object.values(row.permissions), (a) => a.length),
      cell: (row) => {
        const modules = Object.values(row.permissions).filter((a) => a.length).length;
        return (
          <div className="w-48">
            <Meter inline value={modules} max={28} label={`${modules} of 28 modules`} />
          </div>
        );
      },
    },
    {
      id: 'system',
      header: 'Type',
      sortValue: (row) => (row.system ? 1 : 0),
      cell: (row) =>
        row.system ? (
          <Badge tone="info">Built-in</Badge>
        ) : (
          <span className="text-fg-2">Custom</span>
        ),
    },
    updatedCol(),
  ],
  filters: [{ id: 'system', label: 'Built-in', type: 'boolean', value: (row) => row.system }],
  form: [
    {
      title: 'Role',
      fields: [
        field('name', 'Name', 'text', {
          required: true,
          validate: uniqueIn('roles', 'name', 'A role with this name exists.'),
        }),
        field('description', 'Description', 'text', { span: 'full' }),
      ],
    },
    {
      title: 'Permissions',
      description:
        'Choose what this role can do in each module. Editing or deleting implies viewing.',
      fields: [
        field('permissions', 'Permissions', 'custom', {
          span: 'full',
          render: (props) => (
            <PermissionMatrix
              value={props.value as Role['permissions']}
              onChange={props.onChange}
            />
          ),
          display: (v) => <PermissionMatrix value={v as Role['permissions']} />,
        }),
      ],
    },
  ],
  defaults: () => ({ permissions: { dashboard: ['view'] }, system: false, description: '' }),
  canEdit: (row) => !row.system,
  canDelete: (row, ctx) =>
    row.system
      ? 'Built-in roles can’t be deleted.'
      : ctx.db.users.some((u) => u.roleId === row.id)
        ? 'Move its members to another role first.'
        : true,
  actions: [
    {
      id: 'clone',
      label: 'Duplicate role',
      icon: History,
      run: async ([row], ctx) => {
        const id = await ctx.create('roles', {
          ...row!,
          name: `${row!.name} (copy)`,
          system: false,
          permissions: structuredClone(row!.permissions),
        });
        ctx.navigate(`/roles/${id}/edit`);
      },
    },
  ],
  detail: {
    summary: (row, ctx) => [
      {
        label: 'Members',
        value: formatNumber(ctx.db.users.filter((u) => u.roleId === row.id).length),
      },
      {
        label: 'Modules',
        value: `${Object.values(row.permissions).filter((a) => a.length).length} of 28`,
      },
      {
        label: 'Can delete in',
        value: `${Object.values(row.permissions).filter((a) => a.includes('delete')).length} modules`,
      },
    ],
    tabs: [
      {
        id: 'members',
        label: 'Members',
        count: (row, ctx) => ctx.db.users.filter((u) => u.roleId === row.id).length,
        render: (row, ctx) => (
          <MiniTable
            rows={ctx.db.users.filter((u) => u.roleId === row.id)}
            href={(u) => `/users/${u.id}`}
            empty="Nobody has this role."
            columns={[
              { header: 'Name', cell: (u) => <span className="font-medium">{u.name}</span> },
              { header: 'Email', cell: (u) => u.email },
              { header: 'Team', cell: (u) => u.department },
              { header: 'Status', cell: (u) => <StatusBadge value={u.status} /> },
            ]}
          />
        ),
      },
    ],
  },
};

/* -------------------------------- Audit logs -------------------------------- */

const ACTION_TONES: Record<string, 'success' | 'danger' | 'info' | 'warning' | 'neutral'> = {
  create: 'success',
  delete: 'danger',
  update: 'info',
  status: 'info',
  settings: 'warning',
  login: 'neutral',
};

export const auditResource: ResourceConfig<AuditLog> = {
  key: 'audit-logs',
  module: 'audit-logs',
  singular: 'log entry',
  plural: 'Audit logs',
  description: 'A tamper-evident record of every change made in the admin, by whom and from where.',
  icon: History,
  idPrefix: 'AUD',
  title: (row) =>
    `${titleCase(row.action.replace(/-/g, ' '))} · ${row.recordLabel || row.resource}`,
  subtitle: (row) => `${row.actorName} · ${formatDate(row.createdAt, true)} · IP ${row.ip}`,
  searchText: (row) =>
    `${row.actorName} ${row.action} ${row.resource} ${row.recordId} ${row.recordLabel} ${row.changes.map((c) => `${c.field} ${c.to}`).join(' ')}`,
  defaultSort: { id: 'createdAt', desc: true },
  columns: [
    dateCol('createdAt', 'When', { time: true }),
    {
      id: 'actor',
      header: 'User',
      pinned: true,
      sortValue: (row) => row.actorName,
      csv: (row) => row.actorName,
      cell: (row) => <span className="text-fg font-medium whitespace-nowrap">{row.actorName}</span>,
    },
    {
      id: 'action',
      header: 'Action',
      sortValue: (row) => row.action,
      csv: (row) => row.action,
      cell: (row) => (
        <Badge tone={ACTION_TONES[row.action] ?? 'neutral'}>
          {titleCase(row.action.replace(/-/g, ' '))}
        </Badge>
      ),
    },
    {
      id: 'resource',
      header: 'Module',
      sortValue: (row) => row.resource,
      cell: (row) => (
        <span className="text-fg-2">{titleCase(row.resource.replace(/-/g, ' '))}</span>
      ),
    },
    {
      id: 'record',
      header: 'Record',
      sortValue: (row) => row.recordLabel,
      csv: (row) => row.recordLabel,
      cell: (row) => (
        <span className="text-fg-2 block max-w-56 truncate">{row.recordLabel || '—'}</span>
      ),
    },
    {
      id: 'changes',
      header: 'Changes',
      sortValue: (row) => row.changes.length,
      csv: (row) => row.changes.map((c) => `${c.field}: ${c.from} → ${c.to}`).join('; '),
      cell: (row) =>
        row.changes.length ? (
          <span className="text-fg-2 block max-w-72 truncate">
            {row.changes.map((c) => `${c.field}: ${c.to}`).join(', ')}
          </span>
        ) : (
          muted('—')
        ),
    },
    textCol('ip', 'IP address', undefined, { defaultHidden: true, mono: true }),
  ],
  filters: [
    {
      id: 'actor',
      label: 'User',
      type: 'multi',
      options: refOptions('users', (u) => u.name),
      value: (row) => row.actorId,
    },
    {
      id: 'action',
      label: 'Action',
      type: 'multi',
      options: (ctx) =>
        [...new Set(ctx.db['audit-logs'].map((l) => l.action))]
          .sort()
          .map((a) => ({ value: a, label: titleCase(a.replace(/-/g, ' ')) })),
      value: (row) => row.action,
    },
    {
      id: 'resource',
      label: 'Module',
      type: 'multi',
      options: (ctx) =>
        [...new Set(ctx.db['audit-logs'].map((l) => l.resource))]
          .sort()
          .map((r) => ({ value: r, label: titleCase(r.replace(/-/g, ' ')) })),
      value: (row) => row.resource,
    },
    dateFilter('createdAt', 'Date'),
  ],
  stats: (rows) => [
    { label: 'Events', value: formatNumber(rows.length) },
    {
      label: 'Deletions',
      value: formatNumber(rows.filter((r) => r.action === 'delete').length),
      tone: 'danger',
      filter: { action: 'delete' },
    },
    {
      label: 'Settings changes',
      value: formatNumber(rows.filter((r) => r.action === 'settings').length),
      filter: { action: 'settings' },
    },
  ],
  canCreate: false,
  canEdit: false,
  canDelete: 'Audit entries are immutable.',
  detail: {
    hideDetails: true,
    summary: (row) => [
      { label: 'User', value: row.actorName, hint: `IP ${row.ip}` },
      { label: 'When', value: formatDate(row.createdAt, true), hint: timeAgo(row.createdAt) },
      {
        label: 'Module',
        value: titleCase(row.resource.replace(/-/g, ' ')),
        hint: row.recordId || undefined,
      },
    ],
    tabs: [
      {
        id: 'changes',
        label: 'Changes',
        count: (row) => row.changes.length,
        render: (row) => (
          <div>
            {row.recordId && !row.recordId.startsWith('settings') && row.action !== 'delete' && (
              <p className="border-border border-b px-5 py-3 text-sm">
                <RefLink
                  href={
                    row.resource === 'settings' ? '/settings' : `/${row.resource}/${row.recordId}`
                  }
                >
                  Open {row.recordLabel || row.recordId} →
                </RefLink>
              </p>
            )}
            {row.changes.length ? (
              <MiniTable
                rows={row.changes}
                columns={[
                  { header: 'Field', cell: (c) => <span className="font-medium">{c.field}</span> },
                  {
                    header: 'Before',
                    cell: (c) => (
                      <span className="text-danger bg-danger-soft rounded px-1.5 py-0.5 line-through decoration-1">
                        {c.from}
                      </span>
                    ),
                  },
                  {
                    header: 'After',
                    cell: (c) => (
                      <span className="text-success bg-success-soft rounded px-1.5 py-0.5">
                        {c.to}
                      </span>
                    ),
                  },
                ]}
              />
            ) : (
              <p className="text-fg-3 p-5 text-sm">No field-level changes for this event.</p>
            )}
          </div>
        ),
      },
    ],
  },
};
