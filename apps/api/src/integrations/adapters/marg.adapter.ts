import { IntegrationError, str, type AdapterContext, type IntegrationAdapter } from '../adapter.js';

/** Reads `a.b.0.c` style paths from JSON (pure). */
export function pick(value: unknown, path: string): unknown {
  if (!path) return value;
  return path.split('.').reduce<unknown>((current, part) => {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current)) return current[Number(part)];
    return typeof current === 'object' ? (current as Record<string, unknown>)[part] : undefined;
  }, value);
}

/** Extracts { sku, quantity } rows from an ERP stock response using the configured mapping (pure). */
export function mapStockRows(body: unknown, mapping: { listPath: string; skuField: string; quantityField: string }) {
  const list = pick(body, mapping.listPath);
  if (!Array.isArray(list)) {
    throw new IntegrationError(`Expected a list at "${mapping.listPath || '(root)'}" in the ERP response`, false);
  }
  return list
    .map((row) => ({ sku: str(pick(row, mapping.skuField)), quantity: Number(pick(row, mapping.quantityField)) }))
    .filter((row) => row.sku && Number.isFinite(row.quantity));
}

function headers(ctx: AdapterContext): Record<string, string> {
  const name = str(ctx.config['authHeader']) || 'Authorization';
  const value = str(ctx.credentials['apiKey']);
  return value ? { [name]: value } : {};
}

function endpoint(ctx: AdapterContext, field: string): string {
  const base = ctx.require('baseUrl').replace(/\/+$/, '');
  const path = ctx.require(field);
  return /^https?:\/\//.test(path) ? path : `${base}/${path.replace(/^\/+/, '')}`;
}

/**
 * Marg ERP. Marg exposes stock and accepts orders through its e-commerce API
 * add-on, whose endpoint URLs, key and payload layout are issued per licence
 * by Marg. This adapter therefore takes the endpoints and the response field
 * mapping as configuration and talks to exactly what is configured: it never
 * reports success without a real response from the ERP.
 */
export const margAdapter: IntegrationAdapter = {
  key: 'marg',
  name: 'Marg ERP',
  category: 'ERP',
  description: 'Pull stock levels from Marg ERP and push confirmed orders, through the Marg e-commerce API add-on.',
  docsUrl: 'https://margcompusoft.com/',
  sandbox: { supported: false, notes: 'Marg has no public sandbox. Point the endpoints at a test company / test licence provided by your Marg partner.' },
  fields: [
    { key: 'baseUrl', label: 'API base URL', type: 'url', required: true, help: 'Issued by Marg with the e-commerce API add-on.' },
    { key: 'stockPath', label: 'Stock endpoint', type: 'text', required: true, placeholder: '/api/stock', help: 'Path (or full URL) returning current stock.' },
    { key: 'stockMethod', label: 'Stock request method', type: 'select', options: [{ value: 'GET', label: 'GET' }, { value: 'POST', label: 'POST' }] },
    { key: 'stockRequestBody', label: 'Stock request body (JSON, for POST)', type: 'json', help: 'e.g. {"CompanyCode":"ABC","Index":0}' },
    { key: 'listPath', label: 'Path to the item list in the response', type: 'text', placeholder: 'Details.Products', help: 'Dot path; empty when the response itself is the list.' },
    { key: 'skuField', label: 'SKU field', type: 'text', required: true, placeholder: 'code' },
    { key: 'quantityField', label: 'Quantity field', type: 'text', required: true, placeholder: 'stock' },
    { key: 'warehouseCode', label: 'Warehouse to update', type: 'text', required: true, placeholder: 'BOM-01' },
    { key: 'ordersPath', label: 'Order push endpoint (optional)', type: 'text', placeholder: '/api/orders' },
    { key: 'authHeader', label: 'Auth header name', type: 'text', placeholder: 'Authorization' },
    { key: 'apiKey', label: 'Auth header value / API key', type: 'text', secret: true, required: true },
  ],
  operations: [
    { key: 'stock.pull', label: 'Pull stock', description: 'Sets on-hand stock for matching SKUs in the chosen warehouse to the ERP quantity.', manual: true, everyMinutes: 60 },
    { key: 'orders.push', label: 'Push order', description: 'Sends a confirmed order to the ERP (event-driven when an order is confirmed).', manual: false },
  ],
  async testConnection(ctx) {
    const rows = await fetchStock(ctx);
    return { ok: true, message: `ERP responded with ${rows.length} stock row(s)`, details: { sample: rows.slice(0, 3) } };
  },
  async run(ctx, operation, input) {
    if (operation === 'stock.pull') {
      const rows = await fetchStock(ctx);
      return { itemsTotal: rows.length, message: `Fetched ${rows.length} stock row(s)`, output: { rows, warehouseCode: ctx.require('warehouseCode') } };
    }
    if (operation === 'orders.push') {
      if (!str(ctx.config['ordersPath'])) throw new IntegrationError('Order push endpoint is not configured', false);
      const res = await ctx.http({ method: 'POST', url: endpoint(ctx, 'ordersPath'), headers: headers(ctx), body: input['order'] });
      return { itemsTotal: 1, itemsSucceeded: 1, message: `Order ${str((input['order'] as Record<string, unknown>)?.['number'])} accepted by the ERP (HTTP ${res.status})` };
    }
    throw new IntegrationError(`Unknown operation ${operation}`, false);
  },
};

async function fetchStock(ctx: AdapterContext) {
  const method = str(ctx.config['stockMethod']) === 'POST' ? 'POST' : 'GET';
  let body: unknown;
  if (method === 'POST' && str(ctx.config['stockRequestBody'])) {
    try {
      body = JSON.parse(str(ctx.config['stockRequestBody']));
    } catch {
      throw new IntegrationError('Stock request body is not valid JSON', false);
    }
  }
  const res = await ctx.http({ method, url: endpoint(ctx, 'stockPath'), headers: headers(ctx), body, timeoutMs: 60_000 });
  if (typeof res.data === 'string') throw new IntegrationError('The ERP did not return JSON', false);
  return mapStockRows(res.data, {
    listPath: str(ctx.config['listPath']),
    skuField: ctx.require('skuField'),
    quantityField: ctx.require('quantityField'),
  });
}
