import {
  ArrowLeftRight,
  Boxes,
  History,
  PackagePlus,
  Star,
  Warehouse as WarehouseIcon,
} from 'lucide-react';
import { MiniTable } from '@/components/data/mini-table';
import { Badge, Meter, StatusBadge, Thumb } from '@/components/ui/display';
import { stockState } from '../derived';
import type { InventoryItem, StockMovement, Warehouse } from '../types';
import { formatDate, formatMoney, formatNumber, sum, timeAgo } from '../utils';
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
  RefLink,
  statusCol,
  statusFilter,
  textCol,
  uniqueIn,
  updatedCol,
  phoneRule,
} from './helpers';
import type { Ctx, ResourceConfig } from './types';

const MOVEMENT_LABELS: Record<StockMovement['type'], string> = {
  receipt: 'Receipt',
  sale: 'Sale',
  adjustment: 'Adjustment',
  'transfer-in': 'Transfer in',
  'transfer-out': 'Transfer out',
  return: 'Customer return',
  reserve: 'Reserved for order',
  release: 'Reservation released',
};

/** Product name, with the size when the product comes in several. */
const productName = (ctx: Ctx, id: string, variantId?: string) => {
  const product = ctx.get('products', id);
  if (!product) return 'Unknown product';
  const variant = product.variants.length > 1 ? product.variants.find((v) => v.id === variantId) : undefined;
  return variant ? `${product.name} · ${variant.title}` : product.name;
};

export const inventoryResource: ResourceConfig<InventoryItem> = {
  key: 'inventory',
  module: 'inventory',
  singular: 'stock record',
  plural: 'Inventory',
  description: 'Stock on hand by product and location, with reorder alerts.',
  icon: Boxes,
  idPrefix: 'INV',
  siblings: [
    { key: 'inventory', label: 'Stock levels' },
    { key: 'movements', label: 'Movements' },
  ],
  title: (row, ctx) => productName(ctx, row.productId, row.variantId),
  subtitle: (row, ctx) => `${ctx.get('warehouses', row.warehouseId)?.name} · Bin ${row.bin}`,
  status: (row) => stockState(row),
  searchText: (row, ctx) =>
    `${productName(ctx, row.productId, row.variantId)} ${ctx.get('products', row.productId)?.sku} ${row.bin} ${ctx.get('warehouses', row.warehouseId)?.name}`,
  defaultSort: { id: 'available', desc: false },
  columns: [
    {
      id: 'product',
      header: 'Product',
      pinned: true,
      sortValue: (row, ctx) => productName(ctx, row.productId, row.variantId).toLowerCase(),
      csv: (row, ctx) => productName(ctx, row.productId, row.variantId),
      cell: (row, ctx) => {
        const product = ctx.get('products', row.productId);
        return (
          <div className="flex min-w-56 items-center gap-3">
            <Thumb src={product?.image ?? ''} alt="" size={36} />
            <div className="min-w-0">
              <p className="text-fg truncate font-medium">{product?.name}</p>
              <p className="text-fg-3 text-xs">{product?.sku}</p>
            </div>
          </div>
        );
      },
    },
    textCol(
      'warehouse',
      'Location',
      (row, ctx) => ctx.get('warehouses', row.warehouseId)?.name ?? '',
    ),
    textCol('bin', 'Bin', undefined, { mono: true, defaultHidden: true }),
    numberCol('onHand', 'On hand'),
    numberCol('reserved', 'Reserved'),
    numberCol('available', 'Available', (row) => row.onHand - row.reserved),
    numberCol('reorderPoint', 'Reorder at'),
    {
      id: 'value',
      header: 'Stock value',
      align: 'right',
      defaultHidden: true,
      sortValue: (row, ctx) => row.onHand * (ctx.get('products', row.productId)?.cost ?? 0),
      cell: (row, ctx) => (
        <span className="tabular">
          {formatMoney(row.onHand * (ctx.get('products', row.productId)?.cost ?? 0))}
        </span>
      ),
    },
    {
      id: 'state',
      header: 'Status',
      sortValue: (row) => stockState(row),
      cell: (row) => <StatusBadge value={stockState(row)} />,
    },
    updatedCol(),
  ],
  filters: [
    {
      id: 'warehouse',
      label: 'Location',
      type: 'multi',
      options: refOptions('warehouses', (w) => w.name),
      value: (row) => row.warehouseId,
    },
    {
      id: 'state',
      label: 'Stock status',
      type: 'multi',
      options: opts('in-stock', 'low-stock', 'out-of-stock'),
      value: (row) => stockState(row),
    },
    {
      id: 'available',
      label: 'Available',
      type: 'range',
      value: (row) => row.onHand - row.reserved,
    },
  ],
  stats: (rows, ctx) => [
    {
      label: 'Stock records',
      value: formatNumber(rows.length),
      hint: `${formatNumber(sum(rows, (r) => r.onHand))} units on hand`,
    },
    {
      label: 'Low stock',
      value: formatNumber(rows.filter((r) => stockState(r) === 'low-stock').length),
      tone: 'warning',
      filter: { state: 'low-stock' },
    },
    {
      label: 'Out of stock',
      value: formatNumber(rows.filter((r) => stockState(r) === 'out-of-stock').length),
      tone: 'danger',
      filter: { state: 'out-of-stock' },
    },
    {
      label: 'Stock value (at cost)',
      value: formatMoney(
        sum(rows, (r) => r.onHand * r.cost),
      ),
    },
  ],
  form: [
    {
      title: 'Stock record',
      description: 'Start stocking a product at a location by receiving its first units.',
      fields: [
        field('variantId', 'Product', 'select', {
          required: true,
          span: 'full',
          readOnly: (mode) => mode === 'edit',
          options: (ctx) =>
            ctx.db.products.flatMap((p) =>
              p.variants.map((v) => ({
                value: v.id,
                label: `${p.name}${p.variants.length > 1 ? ` · ${v.title}` : ''} (${v.sku})`,
              })),
            ),
          display: (_v, record, ctx) =>
            productName(ctx, String(record.productId), String(record.variantId)),
        }),
        field('warehouseId', 'Location', 'select', {
          required: true,
          readOnly: (mode) => mode === 'edit',
          options: refOptions(
            'warehouses',
            (w) => w.name,
            (w) => w.status === 'active',
          ),
          display: (v, _r, ctx) => ctx.get('warehouses', String(v))?.name,
        }),
        field('bin', 'Bin location', 'text', { placeholder: 'A12-3' }),
        field('onHand', 'Opening quantity', 'number', {
          min: 1,
          required: true,
          readOnly: (mode) => mode === 'edit',
          hint: 'Use “Adjust stock” to change quantities later.',
        }),
        field('reserved', 'Reserved', 'number', { min: 0, readOnly: true, hideOnDetail: true }),
      ],
    },
    {
      title: 'Replenishment',
      fields: [
        field('reorderPoint', 'Reorder point', 'number', {
          min: 0,
          required: true,
          hint: 'Flag as low stock at or below this level.',
        }),
        field('reorderQty', 'Reorder quantity', 'number', { min: 1, required: true }),
      ],
    },
  ],
  defaults: () => ({ onHand: 0, reserved: 0, reorderPoint: 5, reorderQty: 15, bin: '' }),
  prepare: (values) => ({
    ...values,
    onHand: Number(values.onHand),
    reserved: Number(values.reserved ?? 0),
    reorderPoint: Number(values.reorderPoint),
    reorderQty: Number(values.reorderQty),
  }),
  validate: (values, ctx, mode) => {
    if (mode === 'edit') return {};
    const clash = ctx.db.inventory.some(
      (i) => i.variantId === values.variantId && i.warehouseId === values.warehouseId,
    );
    return clash
      ? { warehouseId: 'This product is already stocked here. Adjust the existing record instead.' }
      : {};
  },
  actions: [
    {
      id: 'adjust',
      label: 'Adjust stock',
      icon: PackagePlus,
      primary: true,
      form: {
        title: 'Adjust stock',
        description: (rows, ctx) =>
          `${productName(ctx, rows[0]!.productId, rows[0]!.variantId)} at ${ctx.get('warehouses', rows[0]!.warehouseId)?.name}. Currently ${rows[0]!.onHand} on hand.`,
        fields: [
          field('type', 'Reason', 'radio', {
            span: 'full',
            options: labelled({
              receipt: 'Goods received (purchase order)',
              adjustment: 'Correction / damage / cycle count',
            }),
          }),
          field('quantity', 'Quantity change', 'number', {
            required: true,
            hint: 'Use a negative number to remove stock.',
            validate: (v) => (!Number(v) ? 'Enter a non-zero quantity.' : undefined),
          }),
          field('reference', 'Reference', 'text', { placeholder: 'e.g. PO-2601 or Cycle count' }),
          field('note', 'Note', 'textarea', { span: 'full', rows: 2 }),
        ],
        initial: () => ({ type: 'receipt', quantity: 10, reference: '', note: '' }),
        submitLabel: 'Save adjustment',
      },
      run: async ([row], ctx, values) => {
        const quantity = Number(values.quantity);
        const onHand = row!.onHand + quantity;
        if (onHand < row!.reserved) {
          ctx.toast({
            title: 'Adjustment not saved',
            description: `On hand can’t drop below the ${row!.reserved} units reserved for open orders.`,
            tone: 'error',
          });
          return;
        }
        const receipt = values.type === 'receipt';
        if (receipt && quantity < 0) {
          ctx.toast({ title: 'A receipt must add stock', description: 'Use a correction to remove units.', tone: 'error' });
          return;
        }
        await ctx.api('/inventory/adjustments', {
          method: 'POST',
          body: {
            variantId: row!.variantId,
            warehouseId: row!.warehouseId,
            quantity,
            type: receipt ? 'RECEIPT' : 'ADJUSTMENT',
            reference: String(values.reference || (receipt ? 'Goods receipt' : 'Manual adjustment')),
            reason: String(values.note || (receipt ? 'Goods received' : 'Stock correction')),
          },
        });
        await ctx.refresh('inventory', 'movements', 'products');
        ctx.toast({
          title: 'Stock updated',
          description: `${quantity > 0 ? '+' : ''}${quantity} units · now ${onHand} on hand`,
        });
      },
    },
    {
      id: 'transfer',
      label: 'Transfer',
      icon: ArrowLeftRight,
      form: {
        title: 'Transfer stock',
        description: (rows, ctx) =>
          `Move units of ${productName(ctx, rows[0]!.productId, rows[0]!.variantId)} to another location. ${rows[0]!.onHand - rows[0]!.reserved} available here.`,
        fields: [
          field('to', 'Destination', 'select', {
            required: true,
            span: 'full',
            options: (ctx, values) =>
              ctx.db.warehouses
                .filter((w) => w.status === 'active' && w.id !== values.from)
                .map((w) => ({ value: w.id, label: w.name })),
          }),
          field('quantity', 'Quantity', 'number', { required: true, min: 1 }),
        ],
        initial: (rows) => ({ from: rows[0]!.warehouseId, to: '', quantity: 1 }),
        submitLabel: 'Transfer',
      },
      run: async ([row], ctx, values) => {
        const quantity = Number(values.quantity);
        if (quantity > row!.onHand - row!.reserved) {
          ctx.toast({
            title: 'Not enough available stock',
            description: `Only ${row!.onHand - row!.reserved} units can be moved.`,
            tone: 'error',
          });
          return;
        }
        await ctx.api('/inventory/transfers', {
          method: 'POST',
          body: {
            variantId: row!.variantId,
            fromWarehouseId: row!.warehouseId,
            toWarehouseId: String(values.to),
            quantity,
          },
        });
        await ctx.refresh('inventory', 'movements');
        ctx.toast({
          title: 'Transfer recorded',
          description: `${quantity} units moved to ${ctx.get('warehouses', String(values.to))?.name}.`,
        });
      },
    },
    {
      id: 'reorder',
      label: 'Set reorder point',
      bulk: true,
      form: {
        title: (rows) => `Set reorder point for ${rows.length} record${rows.length > 1 ? 's' : ''}`,
        fields: [
          field('reorderPoint', 'Reorder point', 'number', { required: true, min: 0 }),
          field('reorderQty', 'Reorder quantity', 'number', { required: true, min: 1 }),
        ],
        initial: (rows) => ({
          reorderPoint: rows[0]!.reorderPoint,
          reorderQty: rows[0]!.reorderQty,
        }),
        submitLabel: 'Update',
      },
      run: async (rows, ctx, values) => {
        await ctx.updateMany(
          'inventory',
          rows.map((r) => r.id),
          { reorderPoint: Number(values.reorderPoint), reorderQty: Number(values.reorderQty) },
        );
        ctx.toast({ title: 'Reorder settings updated' });
      },
    },
  ],
  detail: {
    summary: (row, ctx) => [
      { label: 'On hand', value: formatNumber(row.onHand) },
      { label: 'Reserved', value: formatNumber(row.reserved), hint: 'Held for unshipped orders' },
      {
        label: 'Available',
        value: formatNumber(row.onHand - row.reserved),
        hint: <StatusBadge value={stockState(row)} />,
      },
      {
        label: 'Stock value',
        value: formatMoney(row.onHand * row.cost),
        hint: 'At cost',
      },
    ],
    tabs: [
      {
        id: 'movements',
        label: 'Movement history',
        count: (row, ctx) =>
          ctx.db.movements.filter(
            (m) => m.productId === row.productId && m.warehouseId === row.warehouseId,
          ).length,
        render: (row, ctx) => (
          <MiniTable
            rows={ctx.db.movements.filter(
              (m) => m.productId === row.productId && m.warehouseId === row.warehouseId,
            )}
            empty="No movements recorded yet."
            columns={[
              { header: 'Date', cell: (m) => formatDate(m.createdAt, true) },
              { header: 'Type', cell: (m) => MOVEMENT_LABELS[m.type] },
              {
                header: 'Change',
                align: 'right',
                cell: (m) => (
                  <span className={m.quantity > 0 ? 'text-success' : 'text-fg'}>
                    {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                  </span>
                ),
              },
              {
                header: 'Reference',
                cell: (m) =>
                  /^[A-Z]{1,6}-?\d+$/.test(m.reference) ? (
                    <RefLink href={`/orders?q=${encodeURIComponent(m.reference)}`}>{m.reference}</RefLink>
                  ) : (
                    mono(m.reference)
                  ),
              },
              { header: 'By', cell: (m) => muted(m.by) },
            ]}
          />
        ),
      },
    ],
  },
};

export const movementsResource: ResourceConfig<StockMovement> = {
  key: 'movements',
  module: 'inventory',
  singular: 'movement',
  plural: 'Stock movements',
  description: 'Every change to stock levels: receipts, sales, transfers and adjustments.',
  icon: History,
  idPrefix: 'MOV',
  siblings: inventoryResource.siblings,
  title: (row, ctx) => `${MOVEMENT_LABELS[row.type]}: ${productName(ctx, row.productId, row.variantId)}`,
  subtitle: (row, ctx) =>
    `${ctx.get('warehouses', row.warehouseId)?.name} · ${formatDate(row.createdAt, true)}`,
  searchText: (row, ctx) =>
    `${productName(ctx, row.productId, row.variantId)} ${row.reference} ${row.note} ${row.by}`,
  defaultSort: { id: 'createdAt', desc: true },
  canCreate: false,
  canEdit: false,
  canDelete: false,
  columns: [
    dateCol('createdAt', 'Date', { time: true }),
    textCol('product', 'Product', (row, ctx) => productName(ctx, row.productId, row.variantId)),
    textCol(
      'warehouse',
      'Location',
      (row, ctx) => ctx.get('warehouses', row.warehouseId)?.name ?? '',
    ),
    {
      id: 'type',
      header: 'Type',
      sortValue: (row) => row.type,
      cell: (row) => (
        <Badge
          tone={
            row.type === 'sale'
              ? 'neutral'
              : row.type === 'adjustment'
                ? 'warning'
                : row.type === 'receipt'
                  ? 'success'
                  : 'info'
          }
        >
          {MOVEMENT_LABELS[row.type]}
        </Badge>
      ),
    },
    {
      id: 'quantity',
      header: 'Change',
      align: 'right',
      sortValue: (row) => row.quantity,
      cell: (row) => (
        <span className={row.quantity > 0 ? 'text-success tabular' : 'tabular'}>
          {row.quantity > 0 ? `+${row.quantity}` : row.quantity}
        </span>
      ),
    },
    {
      id: 'reference',
      header: 'Reference',
      sortValue: (row) => row.reference,
      cell: (row) =>
        /^[A-Z]{1,6}-?\d+$/.test(row.reference) ? (
          <RefLink href={`/orders?q=${encodeURIComponent(row.reference)}`}>{row.reference}</RefLink>
        ) : (
          mono(row.reference)
        ),
    },
    textCol('by', 'By'),
    textCol('note', 'Note', undefined, { defaultHidden: true }),
  ],
  filters: [
    {
      id: 'type',
      label: 'Type',
      type: 'multi',
      options: labelled(MOVEMENT_LABELS),
      value: (row) => row.type,
    },
    {
      id: 'warehouse',
      label: 'Location',
      type: 'multi',
      options: refOptions('warehouses', (w) => w.name),
      value: (row) => row.warehouseId,
    },
    dateFilter('createdAt', 'Date'),
  ],
  detail: {
    summary: (row, ctx) => [
      { label: 'Change', value: `${row.quantity > 0 ? '+' : ''}${row.quantity} units` },
      {
        label: 'Product',
        value: (
          <RefLink href={`/products/${row.productId}`}>{productName(ctx, row.productId, row.variantId)}</RefLink>
        ),
      },
      { label: 'Location', value: ctx.get('warehouses', row.warehouseId)?.name },
    ],
  },
  form: [
    {
      title: 'Movement',
      fields: [
        field('type', 'Type', 'select', {
          options: labelled(MOVEMENT_LABELS),
          display: (v) => MOVEMENT_LABELS[v as StockMovement['type']],
        }),
        field('quantity', 'Quantity', 'number'),
        field('reference', 'Reference', 'text'),
        field('by', 'Recorded by', 'text'),
        field('note', 'Note', 'textarea', { span: 'full' }),
      ],
    },
  ],
};

export const warehousesResource: ResourceConfig<Warehouse> = {
  key: 'warehouses',
  module: 'warehouses',
  singular: 'warehouse',
  plural: 'Warehouses',
  description: 'Fulfilment centres, stores and partner locations that hold stock.',
  icon: WarehouseIcon,
  idPrefix: 'WH',
  title: (row) => row.name,
  subtitle: (row) => `${row.code} · ${row.city}, ${row.state}`,
  status: (row) => row.status,
  searchText: (row) => `${row.name} ${row.code} ${row.city} ${row.manager}`,
  defaultSort: { id: 'name', desc: false },
  columns: [
    nameCol({ title: (row) => row.name, sub: (row) => `${row.code} · ${row.city}` }),
    {
      id: 'type',
      header: 'Type',
      sortValue: (row) => row.type,
      cell: (row) => (
        <Badge>
          {
            {
              fulfilment: 'Fulfilment centre',
              store: 'Retail store',
              returns: 'Returns centre',
              'third-party': 'Third-party (3PL)',
            }[row.type]
          }
        </Badge>
      ),
    },
    textCol('manager', 'Manager'),
    numberCol('units', 'Units on hand', (row, ctx) =>
      sum(
        ctx.db.inventory.filter((i) => i.warehouseId === row.id),
        (i) => i.onHand,
      ),
    ),
    {
      id: 'utilisation',
      header: 'Utilisation',
      sortValue: (row, ctx) =>
        sum(
          ctx.db.inventory.filter((i) => i.warehouseId === row.id),
          (i) => i.onHand,
        ) / (row.capacity || 1),
      cell: (row, ctx) => {
        const units = sum(
          ctx.db.inventory.filter((i) => i.warehouseId === row.id),
          (i) => i.onHand,
        );
        const ratio = units / (row.capacity || 1);
        return (
          <div className="flex w-36 items-center gap-2">
            <Meter
              value={units}
              max={row.capacity}
              label={`${row.name} utilisation`}
              tone={ratio > 0.85 ? 'danger' : ratio > 0.65 ? 'warning' : 'accent'}
            />
            <span className="text-fg-2 tabular w-10 text-right text-xs">
              {Math.round(ratio * 1000) / 10}%
            </span>
          </div>
        );
      },
    },
    textCol('cutoffTime', 'Dispatch cut-off', undefined, { defaultHidden: true }),
    {
      id: 'isDefault',
      header: 'Default',
      sortValue: (row) => (row.isDefault ? 1 : 0),
      cell: (row) => (row.isDefault ? <Badge tone="accent">Default</Badge> : muted('—')),
    },
    statusCol(),
  ],
  filters: [
    statusFilter(['active', 'inactive']),
    {
      id: 'type',
      label: 'Type',
      type: 'multi',
      options: labelled({
        fulfilment: 'Fulfilment centre',
        store: 'Retail store',
        returns: 'Returns centre',
        'third-party': 'Third-party (3PL)',
      }),
      value: (row) => row.type,
    },
  ],
  form: [
    {
      title: 'Location',
      fields: [
        field('name', 'Name', 'text', { required: true }),
        field('code', 'Code', 'text', {
          required: true,
          hint: 'Short code such as NOI-01, used on labels and reports.',
          validate: (v, values, ctx) =>
            !/^[A-Z0-9-]{2,20}$/.test(String(v ?? ''))
              ? 'Use capital letters, digits and dashes.'
              : uniqueIn('warehouses', 'code', 'This code is taken.')(v, values, ctx),
        }),
        field('type', 'Type', 'select', {
          required: true,
          options: labelled({
            fulfilment: 'Fulfilment centre',
            store: 'Retail store',
            returns: 'Returns centre',
            'third-party': 'Third-party (3PL)',
          }),
        }),
        field('address', 'Address', 'text', { required: true, span: 'full' }),
        field('city', 'City', 'text', { required: true }),
        field('state', 'State', 'text', { required: true }),
        field('pincode', 'PIN code', 'text', {
          required: true,
          validate: (v) =>
            !/^\d{6}$/.test(String(v ?? '')) ? 'Enter a 6-digit PIN code.' : undefined,
        }),
      ],
    },
    {
      title: 'Operations',
      fields: [
        field('manager', 'Manager', 'text'),
        field('phone', 'Phone', 'tel', { validate: phoneRule }),
        field('capacity', 'Capacity', 'number', { suffix: 'units', min: 1, required: true }),
        field('cutoffTime', 'Same-day dispatch cut-off', 'time'),
      ],
    },
    {
      title: 'Status',
      aside: true,
      fields: [
        field('status', 'Status', 'select', { options: opts('active', 'inactive'), span: 'full' }),
        field('isDefault', 'Default fulfilment location', 'switch', { span: 'full' }),
      ],
    },
  ],
  defaults: () => ({
    type: 'fulfilment',
    status: 'active',
    isDefault: false,
    cutoffTime: '15:00',
    capacity: 10000,
  }),
  prepare: (values) => ({ ...values, capacity: Number(values.capacity) }),
  toggle: { field: 'status', on: 'active', off: 'inactive' },
  canDelete: (row, ctx) =>
    row.isDefault
      ? 'The default warehouse can’t be deleted.'
      : ctx.db.inventory.some((i) => i.warehouseId === row.id)
        ? 'This location still holds stock records. Transfer stock and deactivate it instead.'
        : true,
  actions: [
    {
      id: 'default',
      label: 'Make default',
      icon: Star,
      visible: (row) => !row.isDefault && row.status === 'active',
      run: async ([row], ctx) => {
        // The API clears the flag on the previous default.
        await ctx.update('warehouses', row!.id, { isDefault: true }, { action: 'set-default' });
        ctx.toast({ title: `${row!.name} is now the default location` });
      },
    },
  ],
  detail: {
    summary: (row, ctx) => {
      const items = ctx.db.inventory.filter((i) => i.warehouseId === row.id);
      const units = sum(items, (i) => i.onHand);
      return [
        {
          label: 'Units on hand',
          value: formatNumber(units),
          hint: `${Math.round((units / row.capacity) * 100)}% of ${formatNumber(row.capacity)} capacity`,
        },
        {
          label: 'SKUs stocked',
          value: formatNumber(items.length),
          hint: `${items.filter((i) => stockState(i) !== 'in-stock').length} need attention`,
        },
        {
          label: 'Open orders',
          value: formatNumber(
            ctx.db.orders.filter(
              (o) =>
                o.warehouseId === row.id &&
                ['confirmed', 'processing', 'packed'].includes(o.status),
            ).length,
          ),
          hint: `Cut-off ${row.cutoffTime}`,
        },
      ];
    },
    tabs: [
      {
        id: 'stock',
        label: 'Stock',
        count: (row, ctx) => ctx.db.inventory.filter((i) => i.warehouseId === row.id).length,
        render: (row, ctx) => (
          <MiniTable
            rows={ctx.db.inventory
              .filter((i) => i.warehouseId === row.id)
              .sort((a, b) => a.onHand - a.reserved - (b.onHand - b.reserved))}
            href={(i) => `/inventory/${i.id}`}
            max={15}
            columns={[
              {
                header: 'Product',
                cell: (i) => <span className="font-medium">{productName(ctx, i.productId, i.variantId)}</span>,
              },
              { header: 'Bin', cell: (i) => mono(i.bin) },
              { header: 'Available', align: 'right', cell: (i) => i.onHand - i.reserved },
              { header: 'Status', cell: (i) => <StatusBadge value={stockState(i)} /> },
            ]}
          />
        ),
      },
      {
        id: 'orders',
        label: 'Open orders',
        render: (row, ctx) => (
          <MiniTable
            rows={ctx.db.orders.filter(
              (o) =>
                o.warehouseId === row.id &&
                ['confirmed', 'processing', 'packed'].includes(o.status),
            )}
            href={(o) => `/orders/${o.id}`}
            empty="No orders waiting at this location."
            columns={[
              { header: 'Order', cell: (o) => <span className="font-medium">{o.id}</span> },
              { header: 'Placed', cell: (o) => timeAgo(o.createdAt) },
              { header: 'Items', align: 'right', cell: (o) => sum(o.lines, (l) => l.quantity) },
              { header: 'Status', cell: (o) => <StatusBadge value={o.status} /> },
            ]}
          />
        ),
      },
    ],
  },
};

export const ctxProductName = productName;
export type { Ctx };
