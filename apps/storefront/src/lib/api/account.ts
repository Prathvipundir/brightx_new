'use client';

/**
 * Customer-account API helpers (addresses, checkout, orders, payments).
 * Amounts arrive in paise and are converted to rupees here.
 */
import { api } from '@/lib/store';
import type { Address, Totals } from '@/lib/types';
import { type ApiTotals, rupees, toTotals } from './mappers';

export const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh',
  'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana',
  'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep',
  'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry',
  'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand',
  'West Bengal',
];

/* -------------------------------- Addresses ------------------------------- */

export type AddressLabel = 'HOME' | 'WORK' | 'OTHER';

interface ApiAddress {
  id: string;
  label: AddressLabel;
  name: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

export interface AddressDraft {
  label: AddressLabel;
  name: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pincode: string;
}

export const EMPTY_ADDRESS: AddressDraft = {
  label: 'HOME',
  name: '',
  phone: '',
  line1: '',
  line2: '',
  city: '',
  state: '',
  pincode: '',
};

export const LABELS: Record<AddressLabel, string> = { HOME: 'Home', WORK: 'Work', OTHER: 'Other' };

const toAddress = (a: ApiAddress): Address => ({ ...a, label: LABELS[a.label] ?? a.label });

export function draftFrom(address: Address): AddressDraft {
  const label = (Object.entries(LABELS).find(([, value]) => value === address.label)?.[0] ?? 'HOME') as AddressLabel;
  return {
    label,
    name: address.name,
    phone: address.phone,
    line1: address.line1,
    line2: address.line2 ?? '',
    city: address.city,
    state: address.state,
    pincode: address.pincode,
  };
}

export function validateAddress(address: AddressDraft): Record<string, string> {
  const errors: Record<string, string> = {};
  if (address.name.trim().length < 2) errors.name = 'Enter the recipient’s full name.';
  if (!/^(\+91[\s-]?)?[6-9]\d{4}\s?\d{5}$/.test(address.phone.trim()))
    errors.phone = 'Enter a valid 10-digit Indian mobile number.';
  if (address.line1.trim().length < 3) errors.line1 = 'Enter the house number and street.';
  if (address.city.trim().length < 2) errors.city = 'Enter a city.';
  if (!address.state) errors.state = 'Choose a state.';
  if (!/^[1-9]\d{5}$/.test(address.pincode)) errors.pincode = 'Enter a valid 6-digit PIN code.';
  return errors;
}

function addressBody(draft: AddressDraft, isDefault?: boolean) {
  return {
    label: draft.label,
    name: draft.name.trim(),
    phone: draft.phone.replace(/\s+/g, ''),
    line1: draft.line1.trim(),
    line2: draft.line2.trim() || undefined,
    city: draft.city.trim(),
    state: draft.state,
    pincode: draft.pincode,
    isDefault,
  };
}

export async function listAddresses(): Promise<Address[]> {
  return (await api<ApiAddress[]>('/me/addresses')).map(toAddress);
}

export async function createAddress(draft: AddressDraft, isDefault?: boolean): Promise<Address> {
  return toAddress(await api<ApiAddress>('/me/addresses', { method: 'POST', body: addressBody(draft, isDefault) }));
}

export async function updateAddress(id: string, draft: AddressDraft): Promise<Address> {
  return toAddress(await api<ApiAddress>(`/me/addresses/${id}`, { method: 'PATCH', body: addressBody(draft) }));
}

export async function deleteAddress(id: string): Promise<void> {
  await api(`/me/addresses/${id}`, { method: 'DELETE' });
}

export async function setDefaultAddress(id: string): Promise<void> {
  await api(`/me/addresses/${id}/default`, { method: 'POST' });
}

/* -------------------------------- Checkout -------------------------------- */

export type PaymentMethod = 'UPI' | 'CARD' | 'NETBANKING' | 'WALLET' | 'COD';

export interface Serviceability {
  pincode: string;
  serviceable: boolean;
  codAvailable: boolean;
  expressAvailable: boolean;
  estimatedDays: number;
  expressDays: number;
  message: string | null;
}

interface ApiQuote extends ApiTotals {
  lines: { variantId: string; title: string; variantTitle: string; quantity: number; unitPrice: number; issue: string | null }[];
  points: { balance: number; maxRedeemable: number; pointValuePaise: number } | null;
  serviceability: Serviceability | null;
  paymentMethods: { method: PaymentMethod; available: boolean; fee?: number }[];
  issues: string[];
  canPlaceOrder: boolean;
}

export interface Quote {
  totals: Totals;
  points: { balance: number; maxRedeemable: number; pointValue: number } | null;
  serviceability: Serviceability | null;
  paymentMethods: { method: PaymentMethod; available: boolean; fee: number }[];
  issues: string[];
  canPlaceOrder: boolean;
  /** Grand total in paise, sent back with the order so price changes are caught. */
  expectedTotal: number;
}

export interface QuoteInput {
  addressId?: string;
  paymentMethod?: PaymentMethod;
  express?: boolean;
  pointsToRedeem?: number;
}

export async function getQuote(input: QuoteInput, signal?: AbortSignal): Promise<Quote> {
  const quote = await api<ApiQuote>('/checkout/quote', { method: 'POST', body: input, signal });
  return {
    totals: toTotals(quote),
    points: quote.points
      ? { balance: quote.points.balance, maxRedeemable: quote.points.maxRedeemable, pointValue: rupees(quote.points.pointValuePaise) }
      : null,
    serviceability: quote.serviceability,
    paymentMethods: quote.paymentMethods.map((method) => ({ ...method, fee: rupees(method.fee ?? 0) })),
    issues: quote.issues,
    canPlaceOrder: quote.canPlaceOrder,
    expectedTotal: quote.grandTotal,
  };
}

export interface PaymentSession {
  paymentId: string;
  provider: string;
  amount: number;
  currency: string;
  checkout: { provider: string; orderId: string; amount: number; currency: string; keyId?: string };
}

export interface PlacedOrder {
  order: { id: string; number: string; status: string; paymentStatus: string; paymentMethod: string; grandTotal: number };
  payment: PaymentSession | null;
  paymentError: string | null;
  replayed: boolean;
}

export async function placeOrder(
  input: QuoteInput & { addressId: string; paymentMethod: PaymentMethod; expectedTotal: number; note?: string },
  idempotencyKey: string,
): Promise<PlacedOrder> {
  return api<PlacedOrder>('/checkout/orders', {
    method: 'POST',
    body: input,
    headers: { 'Idempotency-Key': idempotencyKey },
  });
}

export async function retryPayment(orderNumber: string): Promise<PaymentSession> {
  const result = await api<{ payment: PaymentSession } | PaymentSession>(`/me/orders/${encodeURIComponent(orderNumber)}/pay`, {
    method: 'POST',
  });
  return 'payment' in result ? result.payment : result;
}

export function newIdempotencyKey(): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
  return `co-${random.replace(/[^A-Za-z0-9_-]/g, '')}`.slice(0, 80);
}
