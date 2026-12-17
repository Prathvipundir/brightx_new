/**
 * GST arithmetic (pure, unit-tested). Amounts in paise, rates in basis points.
 *
 * Intra-state supply (supplier and place of supply in the same state) is taxed
 * as CGST + SGST, half each; inter-state supply as IGST.
 */
export interface GstBreakdown {
  /** Value before tax. */
  taxable: number;
  tax: number;
  cgst: number;
  sgst: number;
  igst: number;
  /** Value including tax. */
  total: number;
}

const normaliseState = (state: string) => state.trim().toLowerCase().replace(/[^a-z]/g, '');

export function isIntraState(supplierState: string, placeOfSupply: string): boolean {
  return normaliseState(supplierState) === normaliseState(placeOfSupply);
}

export function splitGst(input: {
  amount: number;
  rateBps: number;
  /** True when `amount` already includes GST. */
  inclusive: boolean;
  intraState: boolean;
}): GstBreakdown {
  const { amount, rateBps } = input;
  if (amount < 0 || rateBps < 0) throw new RangeError('amount and rate must be non-negative');
  const taxable = input.inclusive ? Math.round((amount * 10_000) / (10_000 + rateBps)) : amount;
  const tax = input.inclusive ? amount - taxable : Math.round((amount * rateBps) / 10_000);
  const cgst = input.intraState ? Math.floor(tax / 2) : 0;
  const sgst = input.intraState ? tax - cgst : 0;
  return {
    taxable,
    tax,
    cgst,
    sgst,
    igst: input.intraState ? 0 : tax,
    total: taxable + tax,
  };
}
