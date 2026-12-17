import {
  Archive,
  Copy,
  FolderTree,
  Layers,
  Package,
  Percent,
  Send,
  SlidersHorizontal,
  Tag,
} from 'lucide-react';
import { MiniTable } from '@/components/data/mini-table';
import { Badge, StatusBadge, Stars } from '@/components/ui/display';
import { categoryChildren, categoryPath, productSales, stockFor, stockState } from '../derived';
import type { Attribute, Brand, Category, Product } from '../types';
import {
  formatDate,
  formatMoney,
  formatNumber,
  formatPercent,
  slugify,
  timeAgo,
} from '../utils';
import {
  dateFilter,
  field,
  labelled,
  muted,
  nameCol,
  numberCol,
  opts,
  refOptions,
  RefLink,
  slugRule,
  statusCol,
  statusFilter,
  textCol,
  uniqueIn,
  updatedCol,
  urlRule,
  emailRule,
} from './helpers';
import type { Ctx, ResourceConfig } from './types';

const parentOf = (ctx: Ctx, categoryId: string) => {
  const category = ctx.get('categories', categoryId);
  return category?.parentId || category?.id || '';
};

export const productsResource: ResourceConfig<Product> = {
  key: 'products',
  module: 'products',
  singular: 'product',
  plural: 'Products',
  description: 'Everything in the catalogue: pricing, organisation, variants and SEO.',
  icon: Package,
  idPrefix: 'PRD',
  title: (row) => row.name,
  subtitle: (row, ctx) =>
    `${row.sku} · ${ctx.get('brands', row.brandId)?.name ?? ''} · ${categoryPath(ctx.db, row.categoryId)}`,
  image: (row) => row.image,
  status: (row) => row.status,
  searchText: (row, ctx) =>
    `${row.name} ${row.sku} ${ctx.get('brands', row.brandId)?.name} ${row.tags.join(' ')}`,
  defaultSort: { id: 'updatedAt', desc: true },
  columns: [
    nameCol({
      title: (row) => row.name,
      sub: (row) => row.sku,
      image: (row) => row.image,
      width: 'min-w-64',
    }),
    textCol('category', 'Category', (row, ctx) => categoryPath(ctx.db, row.categoryId)),
    textCol('brand', 'Brand', (row, ctx) => ctx.get('brands', row.brandId)?.name ?? ''),
    {
      id: 'price',
      header: 'Price',
      align: 'right',
      sortValue: (row) => row.price,
      cell: (row) => (
        <span className="tabular whitespace-nowrap">
          {formatMoney(row.price)}
          {row.mrp > row.price && (
            <span className="text-fg-3 ml-1.5 text-xs line-through">{formatMoney(row.mrp)}</span>
          )}
        </span>
      ),
    },
    {
      id: 'stock',
      header: 'Available',
      align: 'right',
      sortValue: (row, ctx) => stockFor(ctx.db, row.id).available,
      cell: (row, ctx) => {
        const stock = stockFor(ctx.db, row.id);
        return (
          <span className="inline-flex items-center gap-2">
            {stock.available <= 0 ? (
              <Badge tone="danger">Out</Badge>
            ) : stock.low ? (
              <Badge tone="warning">Low</Badge>
            ) : null}
            <span className="tabular">{formatNumber(stock.available)}</span>
          </span>
        );
      },
    },
    numberCol(
      'sold30',
      'Sold (30d)',
      (row, ctx) => productSales(ctx.db.orders).get(row.id)?.units30 ?? 0,
    ),
    {
      id: 'margin',
      header: 'Margin',
      align: 'right',
      defaultHidden: true,
      sortValue: (row) => (row.price - row.cost) / (row.price || 1),
      cell: (row) => (
        <span className="tabular">
          {formatPercent(((row.price - row.cost) / (row.price || 1)) * 100, 0)}
        </span>
      ),
    },
    {
      id: 'rating',
      header: 'Rating',
      defaultHidden: true,
      sortValue: (row) => row.rating,
      cell: (row) => <span className="tabular">★ {row.rating.toFixed(1)}</span>,
    },
    statusCol(),
    updatedCol(),
  ],
  filters: [
    statusFilter(['active', 'draft', 'archived']),
    {
      id: 'category',
      label: 'Category',
      type: 'multi',
      options: refOptions(
        'categories',
        (c) => c.name,
        (c) => !c.parentId,
      ),
      value: (row, ctx) => parentOf(ctx, row.categoryId),
    },
    {
      id: 'brand',
      label: 'Brand',
      type: 'multi',
      options: refOptions('brands', (b) => b.name),
      value: (row) => row.brandId,
    },
    {
      id: 'stock',
      label: 'Stock',
      type: 'multi',
      options: opts('in-stock', 'low-stock', 'out-of-stock'),
      value: (row, ctx) => {
        const s = stockFor(ctx.db, row.id);
        return s.available <= 0 ? 'out-of-stock' : s.low ? 'low-stock' : 'in-stock';
      },
    },
    { id: 'price', label: 'Price', type: 'range', prefix: '₹', value: (row) => row.price },
    { id: 'featured', label: 'Featured', type: 'boolean', value: (row) => row.featured },
    { id: 'onSale', label: 'On sale', type: 'boolean', value: (row) => row.mrp > row.price },
    dateFilter(),
  ],
  stats: (rows, ctx) => [
    { label: 'Products', value: formatNumber(rows.length) },
    {
      label: 'Active',
      value: formatNumber(rows.filter((p) => p.status === 'active').length),
      filter: { status: 'active' },
    },
    {
      label: 'Low or out of stock',
      value: formatNumber(rows.filter((p) => stockFor(ctx.db, p.id).low).length),
      tone: 'warning',
      filter: { stock: 'low-stock,out-of-stock' },
    },
    {
      label: 'Drafts',
      value: formatNumber(rows.filter((p) => p.status === 'draft').length),
      filter: { status: 'draft' },
    },
  ],
  form: [
    {
      title: 'Basics',
      fields: [
        field('name', 'Product name', 'text', {
          required: true,
          span: 'full',
          placeholder: 'e.g. BrightX Floor Cleaner',
        }),
        field('slug', 'URL handle', 'text', {
          required: true,
          prefix: '/products/',
          derive: { from: 'name', transform: slugify },
          validate: slugRule,
          hint: 'Lowercase, hyphenated.',
        }),
        field('sku', 'SKU', 'text', {
          required: true,
          validate: uniqueIn('products', 'sku', 'Another product already uses this SKU.'),
        }),
        field('description', 'Description', 'textarea', { span: 'full', rows: 5 }),
      ],
    },
    {
      title: 'Pricing',
      description: 'Prices include GST. For products sold in several sizes, this edits the first size.',
      fields: [
        field('price', 'Selling price', 'currency', { required: true, min: 1 }),
        field('mrp', 'MRP', 'currency', {
          required: true,
          min: 1,
          hint: 'Shown struck through when higher than the selling price.',
        }),
        field('cost', 'Cost per item', 'currency', {
          min: 0,
          hint: 'Used for margin reports; never shown to customers.',
        }),
        field('gstRateId', 'GST rate', 'select', {
          options: (ctx) => ctx.db['gst-rates'].map((rate) => ({ value: rate.id, label: rate.name })),
          display: (v, _r, ctx) => ctx.db['gst-rates'].find((rate) => rate.id === v)?.name ?? '—',
        }),
        field('hsnCode', 'HSN code', 'text', { placeholder: '3402' }),
      ],
    },
    {
      title: 'Details',
      description: 'Shown on the product page.',
      fields: [
        field('sizeLabel', 'Pack size', 'text', { placeholder: 'e.g. 1 L' }),
        field('subcategory', 'Fragrance or type', 'text', { placeholder: 'e.g. Lavender' }),
        field('highlights', 'Highlights', 'tags', {
          span: 'full',
          hint: 'Short points such as how it cleans. Only include claims you can back up.',
        }),
      ],
    },
    {
      title: 'Media & shipping',
      fields: [
        field('image', 'Main image URL', 'image', { span: 'full', validate: urlRule }),
        field('weight', 'Shipping weight', 'number', { suffix: 'g', min: 0 }),
      ],
    },
    {
      title: 'Search engine listing',
      fields: [
        field('seoTitle', 'Meta title', 'text', {
          span: 'full',
          hint: 'Up to 60 characters.',
          validate: (v) =>
            String(v ?? '').length > 60 ? 'Keep the title under 60 characters.' : undefined,
        }),
        field('seoDescription', 'Meta description', 'textarea', {
          span: 'full',
          rows: 2,
          hint: 'Up to 160 characters.',
          validate: (v) =>
            String(v ?? '').length > 160 ? 'Keep the description under 160 characters.' : undefined,
        }),
      ],
    },
    {
      title: 'Organisation',
      aside: true,
      fields: [
        field('status', 'Status', 'select', {
          required: true,
          options: opts('active', 'draft', 'archived'),
          span: 'full',
        }),
        field('categoryId', 'Category', 'select', {
          required: true,
          span: 'full',
          options: (ctx) =>
            ctx.db.categories
              .map((c) => ({ value: c.id, label: categoryPath(ctx.db, c.id) }))
              .sort((a, b) => a.label.localeCompare(b.label)),
          display: (v, _r, ctx) => categoryPath(ctx.db, String(v)),
        }),
        field('brandId', 'Brand', 'select', {
          required: true,
          span: 'full',
          options: refOptions('brands', (b) => b.name),
          display: (v, _r, ctx) => ctx.get('brands', String(v))?.name,
        }),
        field('tags', 'Tags', 'tags', { span: 'full' }),
        field('featured', 'Feature on homepage', 'switch', { span: 'full' }),
      ],
    },
  ],
  defaults: (ctx) => ({
    status: 'draft',
    gstRateId: ctx.db['gst-rates'].find((rate) => rate.rate === 18)?.id ?? '',
    highlights: [],
    tags: [],
    featured: false,
    rating: 0,
    reviewCount: 0,
    cost: 0,
    weight: 500,
    image: '',
    hsnCode: '',
  }),
  validate: (values) => {
    const errors: Record<string, string> = {};
    if (Number(values.mrp) < Number(values.price))
      errors.mrp = 'MRP can’t be lower than the selling price.';
    if (Number(values.cost) > Number(values.price))
      errors.cost = 'Cost is higher than the selling price: this product would sell at a loss.';
    return errors;
  },
  toggle: {
    field: 'status',
    on: 'active',
    off: 'archived',
    deactivateLabel: 'Archive',
    activateLabel: 'Restore',
  },
  canDelete: (row, ctx) =>
    ctx.db.orders.some((o) => o.lines.some((l) => l.productId === row.id))
      ? 'This product appears in past orders. Archive it instead so order history stays intact.'
      : true,
  actions: [
    {
      id: 'duplicate',
      label: 'Duplicate',
      icon: Copy,
      run: async ([row], ctx) => {
        const id = await ctx.create('products', {
          ...row!,
          name: `${row!.name} (copy)`,
          slug: `${row!.slug}-copy`,
          sku: `${row!.sku}-C`,
          status: 'draft',
        });
        ctx.toast({ title: 'Product duplicated', description: 'Saved as a draft.' });
        ctx.navigate(`/products/${id}/edit`);
      },
    },
    {
      id: 'publish',
      label: 'Publish',
      icon: Send,
      bulk: true,
      visible: (row) => row.status !== 'active',
      run: async (rows, ctx) => {
        await ctx.updateMany(
          'products',
          rows.map((r) => r.id),
          { status: 'active' },
          'publish',
        );
        ctx.toast({ title: `${rows.length} product${rows.length > 1 ? 's' : ''} published` });
      },
    },
    {
      id: 'draft',
      label: 'Move to draft',
      icon: Archive,
      bulk: true,
      visible: (row) => row.status === 'active',
      run: async (rows, ctx) => {
        await ctx.updateMany(
          'products',
          rows.map((r) => r.id),
          { status: 'draft' },
          'unpublish',
        );
        ctx.toast({ title: `${rows.length} product${rows.length > 1 ? 's' : ''} moved to draft` });
      },
    },
    {
      id: 'reprice',
      label: 'Adjust prices',
      icon: Percent,
      bulk: true,
      form: {
        title: (rows) => `Adjust prices for ${rows.length} product${rows.length > 1 ? 's' : ''}`,
        description:
          'Changes the selling price by a percentage, rounded to the nearest ₹10. MRP is unchanged.',
        fields: [
          field('direction', 'Change', 'radio', {
            options: labelled({ down: 'Decrease (markdown)', up: 'Increase' }),
            span: 'full',
          }),
          field('percent', 'By', 'percent', { required: true, min: 1, max: 90 }),
        ],
        initial: () => ({ direction: 'down', percent: 10 }),
        submitLabel: 'Apply prices',
      },
      run: async (rows, ctx, values) => {
        const factor = 1 + ((values.direction === 'down' ? -1 : 1) * Number(values.percent)) / 100;
        for (const row of rows) {
          const price = Math.max(10, Math.round((row.price * factor) / 10) * 10);
          await ctx.update(
            'products',
            row.id,
            { price: Math.min(price, row.mrp) },
            { action: 'reprice' },
          );
        }
        ctx.toast({
          title: 'Prices updated',
          description: `${rows.length} product${rows.length > 1 ? 's' : ''} repriced.`,
        });
      },
    },
  ],
  detail: {
    summary: (row, ctx) => {
      const stock = stockFor(ctx.db, row.id);
      const sales = productSales(ctx.db.orders).get(row.id);
      return [
        {
          label: 'Price',
          value: formatMoney(row.price),
          hint:
            row.mrp > row.price
              ? `MRP ${formatMoney(row.mrp)} · ${Math.round((1 - row.price / row.mrp) * 100)}% off`
              : 'No discount',
        },
        {
          label: 'Margin',
          value: formatPercent(((row.price - row.cost) / (row.price || 1)) * 100, 0),
          hint: `${formatMoney(row.price - row.cost)} per unit`,
        },
        {
          label: 'Available',
          value: formatNumber(stock.available),
          hint: `${stock.onHand} on hand · ${stock.locations} locations`,
        },
        {
          label: 'Sold (30 days)',
          value: formatNumber(sales?.units30 ?? 0),
          hint: `${formatMoney(sales?.revenue ?? 0)} all time`,
        },
      ];
    },
    tabs: [
      {
        id: 'inventory',
        label: 'Inventory',
        count: (row, ctx) => ctx.db.inventory.filter((i) => i.productId === row.id).length,
        render: (row, ctx) => (
          <MiniTable
            rows={ctx.db.inventory.filter((i) => i.productId === row.id)}
            href={(i) => `/inventory/${i.id}`}
            columns={[
              { header: 'Warehouse', cell: (i) => ctx.get('warehouses', i.warehouseId)?.name },
              { header: 'Bin', cell: (i) => muted(i.bin) },
              { header: 'On hand', align: 'right', cell: (i) => i.onHand },
              { header: 'Reserved', align: 'right', cell: (i) => i.reserved },
              { header: 'Available', align: 'right', cell: (i) => i.onHand - i.reserved },
              { header: 'Status', cell: (i) => <StatusBadge value={stockState(i)} /> },
            ]}
          />
        ),
      },
      {
        id: 'orders',
        label: 'Orders',
        count: (row, ctx) =>
          ctx.db.orders.filter((o) => o.lines.some((l) => l.productId === row.id)).length,
        render: (row, ctx) => (
          <MiniTable
            rows={ctx.db.orders.filter((o) => o.lines.some((l) => l.productId === row.id))}
            max={10}
            href={(o) => `/orders/${o.id}`}
            columns={[
              { header: 'Order', cell: (o) => <span className="font-medium">{o.number}</span> },
              { header: 'Customer', cell: (o) => o.customerName },
              { header: 'Date', cell: (o) => formatDate(o.createdAt) },
              {
                header: 'Qty',
                align: 'right',
                cell: (o) => o.lines.find((l) => l.productId === row.id)?.quantity,
              },
              { header: 'Status', cell: (o) => <StatusBadge value={o.status} /> },
            ]}
          />
        ),
      },
      {
        id: 'reviews',
        label: 'Reviews',
        count: (row, ctx) => ctx.db.reviews.filter((r) => r.productId === row.id).length,
        render: (row, ctx) => (
          <MiniTable
            rows={ctx.db.reviews.filter((r) => r.productId === row.id)}
            href={(r) => `/reviews/${r.id}`}
            empty="No reviews yet."
            columns={[
              { header: 'Rating', cell: (r) => <Stars rating={r.rating} /> },
              { header: 'Review', cell: (r) => <span className="font-medium">{r.title}</span> },
              { header: 'Customer', cell: (r) => ctx.get('customers', r.customerId)?.name },
              { header: 'Posted', cell: (r) => timeAgo(r.createdAt) },
              { header: 'Status', cell: (r) => <StatusBadge value={r.status} /> },
            ]}
          />
        ),
      },
    ],
  },
};

export const categoriesResource: ResourceConfig<Category> = {
  key: 'categories',
  module: 'categories',
  singular: 'category',
  plural: 'Categories',
  description: 'The category tree that powers navigation, filters and reporting.',
  icon: FolderTree,
  idPrefix: 'CAT',
  title: (row) => row.name,
  subtitle: (row, ctx) =>
    row.parentId
      ? `Subcategory of ${ctx.get('categories', row.parentId)?.name}`
      : 'Top-level category',
  status: (row) => row.status,
  searchText: (row, ctx) =>
    `${row.name} ${row.slug} ${ctx.get('categories', row.parentId)?.name ?? ''}`,
  defaultSort: { id: 'path', desc: false },
  columns: [
    nameCol({ title: (row) => row.name, sub: (row) => `/${row.slug}` }),
    {
      id: 'path',
      header: 'Parent',
      sortValue: (row, ctx) =>
        `${row.parentId ? ctx.get('categories', row.parentId)?.name : row.name} ${row.parentId ? 1 : 0} ${String(row.sortOrder).padStart(3, '0')}`,
      cell: (row, ctx) =>
        row.parentId ? (
          <RefLink href={`/categories/${row.parentId}`}>
            {ctx.get('categories', row.parentId)?.name}
          </RefLink>
        ) : (
          <Badge tone="accent">Top level</Badge>
        ),
    },
    numberCol(
      'children',
      'Subcategories',
      (row, ctx) => categoryChildren(ctx.db.categories).get(row.id)?.length ?? 0,
    ),
    numberCol(
      'products',
      'Products',
      (row, ctx) =>
        ctx.db.products.filter(
          (p) =>
            p.categoryId === row.id || ctx.get('categories', p.categoryId)?.parentId === row.id,
        ).length,
    ),
    numberCol('sortOrder', 'Position', undefined, { defaultHidden: true }),
    {
      id: 'menu',
      header: 'In menu',
      sortValue: (row) => (row.showInMenu ? 1 : 0),
      cell: (row) => (row.showInMenu ? 'Yes' : muted('No')),
    },
    statusCol(),
    updatedCol(),
  ],
  filters: [
    statusFilter(['active', 'hidden']),
    {
      id: 'level',
      label: 'Level',
      type: 'multi',
      options: labelled({ top: 'Top level', sub: 'Subcategory' }),
      value: (row) => (row.parentId ? 'sub' : 'top'),
    },
    {
      id: 'parent',
      label: 'Parent',
      type: 'multi',
      options: refOptions(
        'categories',
        (c) => c.name,
        (c) => !c.parentId,
      ),
      value: (row) => row.parentId,
    },
  ],
  form: [
    {
      title: 'Category',
      fields: [
        field('name', 'Name', 'text', { required: true }),
        field('slug', 'URL handle', 'text', {
          required: true,
          derive: { from: 'name', transform: slugify },
          validate: (v, values, ctx) =>
            slugRule(v) ??
            uniqueIn('categories', 'slug', 'This handle is already used.')(v, values, ctx),
        }),
        field('parentId', 'Parent category', 'select', {
          options: (ctx, values) => [
            { value: '', label: 'None (top level)' },
            ...ctx.db.categories
              .filter((c) => !c.parentId && c.id !== values.id)
              .map((c) => ({ value: c.id, label: c.name })),
          ],
          display: (v, _r, ctx) =>
            v ? ctx.get('categories', String(v))?.name : 'None (top level)',
        }),
        field('sortOrder', 'Position', 'number', { min: 1, hint: 'Lower numbers appear first.' }),
        field('description', 'Description', 'textarea', { span: 'full', rows: 3 }),
        field('image', 'Banner image URL', 'image', { span: 'full', validate: urlRule }),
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
      title: 'Visibility',
      aside: true,
      fields: [
        field('status', 'Status', 'select', { options: opts('active', 'hidden'), span: 'full' }),
        field('showInMenu', 'Show in navigation menu', 'switch', { span: 'full' }),
      ],
    },
  ],
  defaults: (ctx) => ({
    status: 'active',
    parentId: '',
    sortOrder: ctx.db.categories.length + 1,
    showInMenu: true,
    image: '',
  }),
  prepare: (values) => ({ ...values, sortOrder: Number(values.sortOrder) }),
  toggle: {
    field: 'status',
    on: 'active',
    off: 'hidden',
    deactivateLabel: 'Hide',
    activateLabel: 'Show',
  },
  canDelete: (row, ctx) => {
    if (categoryChildren(ctx.db.categories).get(row.id)?.length)
      return 'Move or delete its subcategories first.';
    if (ctx.db.products.some((p) => p.categoryId === row.id))
      return 'Products are assigned to this category. Reassign them first.';
    return true;
  },
  detail: {
    summary: (row, ctx) => [
      {
        label: 'Products',
        value: formatNumber(
          ctx.db.products.filter(
            (p) =>
              p.categoryId === row.id || ctx.get('categories', p.categoryId)?.parentId === row.id,
          ).length,
        ),
      },
      {
        label: 'Subcategories',
        value: formatNumber(categoryChildren(ctx.db.categories).get(row.id)?.length ?? 0),
      },
      {
        label: 'Revenue (all time)',
        value: formatMoney(
          ctx.db.products
            .filter(
              (p) =>
                p.categoryId === row.id || ctx.get('categories', p.categoryId)?.parentId === row.id,
            )
            .reduce((sum, p) => sum + (productSales(ctx.db.orders).get(p.id)?.revenue ?? 0), 0),
        ),
      },
    ],
    tabs: [
      {
        id: 'children',
        label: 'Subcategories',
        count: (row, ctx) => categoryChildren(ctx.db.categories).get(row.id)?.length ?? 0,
        render: (row, ctx) => (
          <MiniTable
            rows={ctx.db.categories
              .filter((c) => c.parentId === row.id)
              .sort((a, b) => a.sortOrder - b.sortOrder)}
            href={(c) => `/categories/${c.id}`}
            empty="No subcategories."
            columns={[
              { header: 'Position', cell: (c) => c.sortOrder },
              { header: 'Name', cell: (c) => <span className="font-medium">{c.name}</span> },
              {
                header: 'Products',
                align: 'right',
                cell: (c) => ctx.db.products.filter((p) => p.categoryId === c.id).length,
              },
              { header: 'Status', cell: (c) => <StatusBadge value={c.status} /> },
            ]}
          />
        ),
      },
      {
        id: 'products',
        label: 'Products',
        render: (row, ctx) => (
          <MiniTable
            rows={ctx.db.products.filter(
              (p) =>
                p.categoryId === row.id || ctx.get('categories', p.categoryId)?.parentId === row.id,
            )}
            href={(p) => `/products/${p.id}`}
            empty="No products in this category."
            columns={[
              { header: 'Product', cell: (p) => <span className="font-medium">{p.name}</span> },
              { header: 'Brand', cell: (p) => ctx.get('brands', p.brandId)?.name },
              { header: 'Price', align: 'right', cell: (p) => formatMoney(p.price) },
              { header: 'Status', cell: (p) => <StatusBadge value={p.status} /> },
            ]}
          />
        ),
      },
    ],
  },
};

export const brandsResource: ResourceConfig<Brand> = {
  key: 'brands',
  module: 'brands',
  singular: 'brand',
  plural: 'Brands',
  description: 'The brands sold in the store and how their products perform.',
  icon: Tag,
  idPrefix: 'BRD',
  title: (row) => row.name,
  subtitle: (row) => [row.country, row.founded ? `Founded ${row.founded}` : ''].filter(Boolean).join(' · '),
  status: (row) => row.status,
  searchText: (row) => `${row.name} ${row.country} ${row.contactEmail}`,
  defaultSort: { id: 'name', desc: false },
  columns: [
    nameCol({
      title: (row) => row.name,
      sub: (row) => row.website.replace(/^https?:\/\//, ''),
      avatar: true,
    }),
    textCol('country', 'Country'),
    numberCol(
      'products',
      'Products',
      (row, ctx) => ctx.db.products.filter((p) => p.brandId === row.id).length,
    ),
    {
      id: 'revenue',
      header: 'Revenue',
      align: 'right',
      sortValue: (row, ctx) =>
        ctx.db.products
          .filter((p) => p.brandId === row.id)
          .reduce((sum, p) => sum + (productSales(ctx.db.orders).get(p.id)?.revenue ?? 0), 0),
      cell: (row, ctx) => (
        <span className="tabular">
          {formatMoney(
            ctx.db.products
              .filter((p) => p.brandId === row.id)
              .reduce((sum, p) => sum + (productSales(ctx.db.orders).get(p.id)?.revenue ?? 0), 0),
          )}
        </span>
      ),
    },
    numberCol('commission', 'Commission', undefined, { suffix: '%' }),
    {
      id: 'featured',
      header: 'Featured',
      sortValue: (row) => (row.featured ? 1 : 0),
      cell: (row) => (row.featured ? <Badge tone="accent">Featured</Badge> : muted('—')),
    },
    statusCol(),
    updatedCol(),
  ],
  filters: [
    statusFilter(['active', 'inactive']),
    { id: 'featured', label: 'Featured', type: 'boolean', value: (row) => row.featured },
    {
      id: 'country',
      label: 'Country',
      type: 'multi',
      options: (ctx) =>
        [...new Set(ctx.db.brands.map((b) => b.country))].map((c) => ({ value: c, label: c })),
      value: (row) => row.country,
    },
  ],
  form: [
    {
      title: 'Brand',
      fields: [
        field('name', 'Name', 'text', {
          required: true,
          validate: uniqueIn('brands', 'name', 'A brand with this name already exists.'),
        }),
        field('slug', 'URL handle', 'text', {
          required: true,
          prefix: '/brands/',
          derive: { from: 'name', transform: slugify },
          validate: slugRule,
        }),
        field('country', 'Country', 'text', { required: true }),
        field('founded', 'Founded', 'number', { min: 1800, max: new Date().getFullYear() }),
        field('description', 'Brand story', 'textarea', { span: 'full', rows: 4 }),
      ],
    },
    {
      title: 'Partnership',
      fields: [
        field('website', 'Website', 'url', { validate: urlRule }),
        field('contactEmail', 'Partner contact', 'email', { validate: emailRule }),
        field('commission', 'Commission', 'percent', {
          min: 0,
          max: 60,
          required: true,
          hint: 'For partner brands: the store’s share of each sale. Use 0 for the store’s own brand.',
        }),
      ],
    },
    {
      title: 'Visibility',
      aside: true,
      fields: [
        field('status', 'Status', 'select', { options: opts('active', 'inactive'), span: 'full' }),
        field('featured', 'Featured on brands page', 'switch', { span: 'full' }),
      ],
    },
  ],
  defaults: () => ({
    status: 'active',
    featured: false,
    commission: 0,
    country: 'India',
  }),
  prepare: (values) => ({
    ...values,
    commission: Number(values.commission),
    founded: values.founded ? Number(values.founded) : 0,
  }),
  toggle: { field: 'status', on: 'active', off: 'inactive' },
  canDelete: (row, ctx) =>
    ctx.db.products.some((p) => p.brandId === row.id)
      ? 'This brand still has products. Deactivate it instead.'
      : true,
  detail: {
    summary: (row, ctx) => {
      const products = ctx.db.products.filter((p) => p.brandId === row.id);
      const revenue = products.reduce(
        (sum, p) => sum + (productSales(ctx.db.orders).get(p.id)?.revenue ?? 0),
        0,
      );
      return [
        {
          label: 'Products',
          value: formatNumber(products.length),
          hint: `${products.filter((p) => p.status === 'active').length} active`,
        },
        { label: 'Revenue (all time)', value: formatMoney(revenue) },
        {
          label: 'Store commission',
          value: formatMoney(Math.round((revenue * row.commission) / 100)),
          hint: `${row.commission}% of revenue`,
        },
      ];
    },
    tabs: [
      {
        id: 'products',
        label: 'Products',
        count: (row, ctx) => ctx.db.products.filter((p) => p.brandId === row.id).length,
        render: (row, ctx) => (
          <MiniTable
            rows={ctx.db.products.filter((p) => p.brandId === row.id)}
            href={(p) => `/products/${p.id}`}
            columns={[
              { header: 'Product', cell: (p) => <span className="font-medium">{p.name}</span> },
              { header: 'Category', cell: (p) => categoryPath(ctx.db, p.categoryId) },
              { header: 'Price', align: 'right', cell: (p) => formatMoney(p.price) },
              {
                header: 'Sold',
                align: 'right',
                cell: (p) => productSales(ctx.db.orders).get(p.id)?.units ?? 0,
              },
              { header: 'Status', cell: (p) => <StatusBadge value={p.status} /> },
            ]}
          />
        ),
      },
    ],
  },
};

export const attributesResource: ResourceConfig<Attribute> = {
  key: 'attributes',
  module: 'attributes',
  singular: 'attribute',
  plural: 'Product attributes',
  description: 'Variant options and specifications, and where they apply.',
  icon: SlidersHorizontal,
  idPrefix: 'ATR',
  title: (row) => row.name,
  subtitle: (row) => `${row.code} · ${row.type}`,
  status: (row) => row.status,
  searchText: (row) => `${row.name} ${row.code} ${row.values.join(' ')}`,
  defaultSort: { id: 'name', desc: false },
  columns: [
    nameCol({ title: (row) => row.name, sub: (row) => row.code }),
    {
      id: 'type',
      header: 'Type',
      sortValue: (row) => row.type,
      cell: (row) => <Badge>{row.type}</Badge>,
    },
    {
      id: 'values',
      header: 'Values',
      sortValue: (row) => row.values.length,
      cell: (row) =>
        row.values.length ? (
          <span className="text-fg-2 block max-w-72 truncate">
            <span className="text-fg tabular mr-1.5">{row.values.length}</span>
            {row.values.slice(0, 5).join(', ')}
            {row.values.length > 5 && '…'}
          </span>
        ) : (
          muted('Free input')
        ),
    },
    {
      id: 'scope',
      header: 'Applies to',
      sortValue: (row) => row.categoryIds.length,
      cell: (row, ctx) =>
        row.categoryIds.length
          ? row.categoryIds.map((id) => ctx.get('categories', id)?.name).join(', ')
          : muted('All categories'),
    },
    {
      id: 'filterable',
      header: 'Filterable',
      sortValue: (row) => (row.filterable ? 1 : 0),
      cell: (row) => (row.filterable ? 'Yes' : muted('No')),
    },
    {
      id: 'required',
      header: 'Required',
      defaultHidden: true,
      sortValue: (row) => (row.required ? 1 : 0),
      cell: (row) => (row.required ? 'Yes' : muted('No')),
    },
    statusCol(),
    updatedCol(),
  ],
  filters: [
    statusFilter(['active', 'inactive']),
    selectFilterType(),
    { id: 'filterable', label: 'Filterable', type: 'boolean', value: (row) => row.filterable },
  ],
  form: [
    {
      title: 'Attribute',
      fields: [
        field('name', 'Name', 'text', { required: true }),
        field('code', 'Code', 'text', {
          required: true,
          derive: { from: 'name', transform: (v) => slugify(v).replace(/-/g, '_') },
          validate: (v, values, ctx) =>
            !/^[a-z][a-z0-9_]*$/.test(String(v ?? ''))
              ? 'Lowercase letters, numbers and underscores.'
              : uniqueIn('attributes', 'code', 'This code is already used.')(v, values, ctx),
          hint: 'Used in feeds and the API. Can’t contain spaces.',
        }),
        field('type', 'Input type', 'select', {
          required: true,
          options: labelled({
            select: 'Dropdown',
            swatch: 'Colour swatch',
            text: 'Free text',
            number: 'Number',
            boolean: 'Yes / no',
          }),
        }),
        field('values', 'Allowed values', 'tags', {
          span: 'full',
          visible: (v) => v.type === 'select' || v.type === 'swatch',
          hint: 'Press Enter after each value.',
        }),
      ],
    },
    {
      title: 'Behaviour',
      fields: [
        field('filterable', 'Show as a storefront filter', 'switch', { span: 'full' }),
        field('required', 'Required on products', 'switch', { span: 'full' }),
        field('categoryIds', 'Applies to categories', 'multiselect', {
          span: 'full',
          hint: 'Leave empty to use everywhere.',
          options: refOptions(
            'categories',
            (c) => c.name,
            (c) => !c.parentId,
          ),
          display: (v, _r, ctx) =>
            (v as string[]).length
              ? (v as string[]).map((id) => ctx.get('categories', id)?.name).join(', ')
              : 'All categories',
        }),
      ],
    },
    {
      title: 'Status',
      aside: true,
      fields: [
        field('status', 'Status', 'select', { options: opts('active', 'inactive'), span: 'full' }),
      ],
    },
  ],
  defaults: () => ({
    type: 'select',
    values: [],
    filterable: true,
    required: false,
    categoryIds: [],
    status: 'active',
  }),
  validate: (values) =>
    (values.type === 'select' || values.type === 'swatch') && !(values.values as string[])?.length
      ? { values: 'Add at least one value.' }
      : {},
  toggle: { field: 'status', on: 'active', off: 'inactive' },
  canDelete: (row) =>
    row.code === 'colour' || row.required
      ? 'Required attributes can’t be deleted. Deactivate it instead.'
      : true,
  actions: [
    {
      id: 'add-values',
      label: 'Add values',
      icon: Layers,
      primary: true,
      visible: (row) => row.type === 'select' || row.type === 'swatch',
      form: {
        title: (rows) => `Add values to ${rows[0]!.name}`,
        fields: [field('values', 'New values', 'tags', { span: 'full', required: true })],
        initial: () => ({ values: [] }),
        submitLabel: 'Add values',
      },
      run: async ([row], ctx, values) => {
        const added = (values.values as string[]).filter((v) => !row!.values.includes(v));
        await ctx.update('attributes', row!.id, { values: [...row!.values, ...added] });
        ctx.toast({ title: `${added.length} value${added.length === 1 ? '' : 's'} added` });
      },
    },
  ],
};

function selectFilterType() {
  return {
    id: 'type',
    label: 'Type',
    type: 'multi' as const,
    options: labelled({
      select: 'Dropdown',
      swatch: 'Swatch',
      text: 'Text',
      number: 'Number',
      boolean: 'Yes / no',
    }),
    value: (row: Attribute) => row.type,
  };
}
