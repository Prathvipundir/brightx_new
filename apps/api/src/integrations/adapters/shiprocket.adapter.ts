import { IntegrationError, str, type AdapterContext, type IntegrationAdapter } from '../adapter.js';

const API = 'https://apiv2.shiprocket.in/v1/external';
const tokens = new Map<string, { token: string; expiresAt: number }>();

/** Shiprocket courier status → our shipment status (null = informational scan). */
export function mapShiprocketStatus(status: string): 'PICKED_UP' | 'IN_TRANSIT' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'RTO' | 'EXCEPTION' | null {
  const s = status.toUpperCase().replace(/[_-]/g, ' ').trim();
  if (s.startsWith('RTO')) return 'RTO';
  if (s === 'DELIVERED') return 'DELIVERED';
  if (s.includes('OUT FOR DELIVERY')) return 'OUT_FOR_DELIVERY';
  if (s.includes('PICKED UP') || s === 'SHIPPED') return 'PICKED_UP';
  if (s.includes('IN TRANSIT') || s.includes('REACHED') || s.includes('IN SCAN')) return 'IN_TRANSIT';
  if (s.includes('UNDELIVERED') || s.includes('LOST') || s.includes('DAMAGED') || s.includes('EXCEPTION')) return 'EXCEPTION';
  return null;
}

async function token(ctx: AdapterContext): Promise<string> {
  const email = ctx.require('email');
  const cached = tokens.get(email);
  if (cached && cached.expiresAt > Date.now()) return cached.token;
  const res = await ctx.http<{ token: string }>({ method: 'POST', url: `${API}/auth/login`, body: { email, password: ctx.require('password') } });
  if (!res.data.token) throw new IntegrationError('Shiprocket did not return a token', false);
  // Tokens are valid for 10 days; refresh after 9.
  tokens.set(email, { token: res.data.token, expiresAt: Date.now() + 9 * 86_400_000 });
  return res.data.token;
}

export interface ShiprocketBooking {
  reference: string;
  orderDate: Date;
  customer: { name: string; email: string; phone: string; line1: string; line2?: string | null; city: string; state: string; pincode: string };
  items: { name: string; sku: string; units: number; sellingPrice: number; hsn?: string | null }[];
  cod: boolean;
  /** Paise. */
  subTotal: number;
  weightGrams: number;
}

const rupees = (paise: number) => Math.round(paise) / 100;

/**
 * Shiprocket aggregator: books shipments (order + AWB), pulls tracking and
 * receives tracking webhooks. Shiprocket has no sandbox: use a test account
 * and do not request pickups for test bookings.
 */
export const shiprocketAdapter: IntegrationAdapter = {
  key: 'shiprocket',
  name: 'Shiprocket',
  category: 'SHIPPING',
  description: 'Book shipments and get AWBs from 25+ couriers, with automatic tracking updates.',
  docsUrl: 'https://apidocs.shiprocket.in/',
  sandbox: {
    supported: false,
    notes: 'Shiprocket has no sandbox. Use a separate API user on a test account; bookings are real but are not picked up unless you request a pickup.',
  },
  webhookPath: '/integrations/shiprocket/webhook',
  fields: [
    { key: 'email', label: 'API user email', type: 'email', required: true, help: 'Create an API user under Settings → API in Shiprocket.' },
    { key: 'password', label: 'API user password', type: 'text', secret: true, required: true },
    { key: 'pickupLocation', label: 'Pickup location name', type: 'text', required: true, help: 'Exactly as named under Settings → Pickup addresses.' },
    { key: 'courierId', label: 'Preferred courier id (optional)', type: 'number', help: 'Leave empty to let Shiprocket recommend a courier.' },
    { key: 'webhookToken', label: 'Webhook token', type: 'text', secret: true, help: 'Shiprocket sends it in the x-api-key header of tracking webhooks.' },
    { key: 'packageLengthCm', label: 'Default box length (cm)', type: 'number' },
    { key: 'packageBreadthCm', label: 'Default box breadth (cm)', type: 'number' },
    { key: 'packageHeightCm', label: 'Default box height (cm)', type: 'number' },
  ],
  operations: [
    { key: 'shipment.book', label: 'Book shipment', description: 'Creates the order in Shiprocket and assigns an AWB (used when dispatching with the Shiprocket carrier).', manual: false },
    { key: 'tracking.sync', label: 'Sync tracking', description: 'Pulls the latest courier scans for open Shiprocket shipments.', manual: true, everyMinutes: 60 },
  ],
  async testConnection(ctx) {
    const auth = await token(ctx);
    const res = await ctx.http<{ data?: { shipping_address?: { pickup_location: string }[] } }>({
      url: `${API}/settings/company/pickup`,
      headers: { Authorization: `Bearer ${auth}` },
    });
    const locations = (res.data.data?.shipping_address ?? []).map((a) => a.pickup_location);
    const wanted = str(ctx.config['pickupLocation']);
    if (wanted && !locations.includes(wanted)) {
      return { ok: false, message: `Signed in, but pickup location "${wanted}" does not exist. Available: ${locations.join(', ') || 'none'}` };
    }
    return { ok: true, message: `Signed in to Shiprocket (${locations.length} pickup location(s))`, details: { pickupLocations: locations } };
  },
  async run(ctx, operation, input) {
    const auth = { Authorization: `Bearer ${await token(ctx)}` };
    if (operation === 'shipment.book') {
      const booking = input['booking'] as ShiprocketBooking & { orderDate: string };
      const [first, ...rest] = booking.customer.name.trim().split(/\s+/);
      const created = await ctx.http<{ order_id: number; shipment_id: number; status_code?: number }>({
        method: 'POST',
        url: `${API}/orders/create/adhoc`,
        headers: auth,
        body: {
          order_id: booking.reference,
          order_date: new Date(booking.orderDate).toISOString().slice(0, 16).replace('T', ' '),
          pickup_location: ctx.require('pickupLocation'),
          billing_customer_name: first,
          billing_last_name: rest.join(' '),
          billing_address: booking.customer.line1,
          billing_address_2: booking.customer.line2 ?? '',
          billing_city: booking.customer.city,
          billing_pincode: booking.customer.pincode,
          billing_state: booking.customer.state,
          billing_country: 'India',
          billing_email: booking.customer.email,
          billing_phone: booking.customer.phone.replace(/\D/g, '').slice(-10),
          shipping_is_billing: true,
          order_items: booking.items.map((i) => ({ name: i.name, sku: i.sku, units: i.units, selling_price: rupees(i.sellingPrice), hsn: i.hsn ?? '' })),
          payment_method: booking.cod ? 'COD' : 'Prepaid',
          sub_total: rupees(booking.subTotal),
          length: Number(ctx.config['packageLengthCm'] ?? 30),
          breadth: Number(ctx.config['packageBreadthCm'] ?? 25),
          height: Number(ctx.config['packageHeightCm'] ?? 10),
          weight: Math.max(0.1, booking.weightGrams / 1000),
        },
      });
      if (!created.data.shipment_id) throw new IntegrationError('Shiprocket did not create a shipment', false, undefined, { response: created.data });
      const courierId = Number(ctx.config['courierId'] ?? 0);
      const assigned = await ctx.http<{ awb_assign_status: number; response?: { data?: { awb_code?: string; courier_name?: string } }; message?: string }>({
        method: 'POST',
        url: `${API}/courier/assign/awb`,
        headers: auth,
        body: { shipment_id: created.data.shipment_id, ...(courierId ? { courier_id: courierId } : {}) },
      });
      const awb = assigned.data.response?.data?.awb_code;
      if (assigned.data.awb_assign_status !== 1 || !awb) {
        throw new IntegrationError(`Shiprocket created the order but could not assign an AWB: ${assigned.data.message ?? 'no courier available'}`, false);
      }
      return {
        itemsTotal: 1,
        itemsSucceeded: 1,
        message: `Booked ${booking.reference}: AWB ${awb} with ${assigned.data.response?.data?.courier_name ?? 'courier'}`,
        output: { awb, courier: assigned.data.response?.data?.courier_name, shiprocketOrderId: created.data.order_id, shiprocketShipmentId: created.data.shipment_id },
      };
    }
    if (operation === 'tracking.sync') {
      const awbs = (input['awbs'] as string[] | undefined) ?? [];
      const updates: { awb: string; events: { status: string; mapped: string | null; location: string; description: string; at: string }[] }[] = [];
      let failed = 0;
      for (const awb of awbs) {
        try {
          const res = await ctx.http<{ tracking_data?: { shipment_track_activities?: { date: string; status: string; activity: string; location: string; 'sr-status-label'?: string }[] } }>({
            url: `${API}/courier/track/awb/${encodeURIComponent(awb)}`,
            headers: auth,
          });
          const activities = res.data.tracking_data?.shipment_track_activities ?? [];
          updates.push({
            awb,
            events: activities.map((a) => {
              const label = a['sr-status-label'] ?? a.status;
              return { status: label, mapped: mapShiprocketStatus(label), location: a.location, description: a.activity, at: a.date };
            }),
          });
        } catch (error) {
          failed += 1;
          await ctx.log('WARN', `Tracking failed for ${awb}: ${(error as Error).message}`);
        }
      }
      return { itemsTotal: awbs.length, itemsSucceeded: awbs.length - failed, itemsFailed: failed, message: `Tracked ${awbs.length - failed}/${awbs.length} shipment(s)`, output: { updates } };
    }
    throw new IntegrationError(`Unknown operation ${operation}`, false);
  },
};
