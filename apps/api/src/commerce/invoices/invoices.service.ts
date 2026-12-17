import { Injectable, NotFoundException } from '@nestjs/common';
import type { Invoice, Prisma } from '@brightxstain/database';
import { isIntraState, splitGst } from '../../catalog/gst/gst.math.js';
import { SettingsService } from '../../configuration/settings.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { nextInvoiceNumber } from '../numbering.js';
import { allocate } from '../pricing-engine.js';
import { toText } from '../../common/utils/text.js';

type Tx = Prisma.TransactionClient;

export interface InvoiceLine {
  description: string;
  sku: string;
  hsnCode: string | null;
  quantity: number;
  unitPrice: number;
  discount: number;
  taxable: number;
  rateBps: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

interface AddressSnapshot {
  name?: string;
  line1?: string;
  line2?: string | null;
  city?: string;
  state?: string;
  pincode?: string;
  phone?: string;
}

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SettingsService,
  ) {}

  /** Issues the order's tax invoice (once; later calls return the existing one). */
  async issueTaxInvoice(tx: Tx, orderId: string): Promise<Invoice> {
    const existing = await tx.invoice.findFirst({ where: { orderId, type: 'TAX_INVOICE' } });
    if (existing) return existing;
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } });
    const lines: InvoiceLine[] = order.items.map((item) => ({
      description: `${item.productName} (${item.variantTitle})`,
      sku: item.sku,
      hsnCode: item.hsnCode,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      discount: item.discount,
      taxable: item.taxableAmount,
      rateBps: item.gstRateBps,
      cgst: item.cgst,
      sgst: item.sgst,
      igst: item.igst,
      total: item.total,
    }));
    const charges = order.shippingTotal + order.codFee + order.giftWrapFee;
    return this.create(tx, 'TAX_INVOICE', order, lines, charges, order.grandTotal, null);
  }

  /**
   * Issues a credit note for a processed refund, if the order was invoiced.
   * The refunded amount is spread over the returned lines (or all lines) and the
   * GST in it is reversed at each line's rate.
   */
  async issueCreditNote(tx: Tx, refundId: string): Promise<Invoice | null> {
    const refund = await tx.refund.findUniqueOrThrow({
      where: { id: refundId },
      include: { return: { include: { items: true } }, creditNote: true },
    });
    if (refund.creditNote) return refund.creditNote;
    const invoiced = await tx.invoice.count({ where: { orderId: refund.orderId, type: 'TAX_INVOICE' } });
    if (!invoiced) return null;
    const order = await tx.order.findUniqueOrThrow({ where: { id: refund.orderId }, include: { items: true } });

    const basis = refund.return
      ? refund.return.items.map((ri) => ({ item: order.items.find((i) => i.id === ri.orderItemId)!, quantity: ri.quantity, weight: ri.amount }))
      : order.items.map((item) => ({ item, quantity: item.quantity, weight: item.total }));
    const goodsValue = basis.reduce((sum, b) => sum + b.weight, 0);
    const goodsRefund = Math.min(refund.amount, goodsValue);
    const shares = allocate(goodsRefund, basis.map((b) => b.weight));
    const store = await this.settings.get('store');
    const intra = isIntraState(store.state, order.placeOfSupply);
    const lines: InvoiceLine[] = basis.map((b, i) => {
      const gst = splitGst({ amount: shares[i]!, rateBps: b.item.gstRateBps, inclusive: true, intraState: intra });
      return {
        description: `${b.item.productName} (${b.item.variantTitle})`,
        sku: b.item.sku,
        hsnCode: b.item.hsnCode,
        quantity: b.quantity,
        unitPrice: b.item.unitPrice,
        discount: 0,
        taxable: gst.taxable,
        rateBps: b.item.gstRateBps,
        cgst: gst.cgst,
        sgst: gst.sgst,
        igst: gst.igst,
        total: shares[i]!,
      };
    });
    return this.create(tx, 'CREDIT_NOTE', order, lines, refund.amount - goodsRefund, refund.amount, refund.id);
  }

  async forOrder(orderId: string) {
    return this.prisma.invoice.findMany({ where: { orderId }, orderBy: { issuedAt: 'asc' } });
  }

  async get(id: string) {
    const invoice = await this.prisma.invoice.findUnique({ where: { id }, include: { order: { select: { number: true, customerId: true, placedAt: true, paymentMethod: true } } } });
    if (!invoice) throw new NotFoundException('Invoice not found');
    return invoice;
  }

  /** Printable HTML (the browser's "Save as PDF" produces the PDF). */
  renderHtml(invoice: Invoice & { order: { number: string; placedAt: Date; paymentMethod: string } }): string {
    const esc = (value: unknown) =>
      toText(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
    const money = (paise: number) => (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const lines = invoice.lines as unknown as InvoiceLine[];
    const buyer = invoice.buyerAddress as AddressSnapshot;
    const title = invoice.type === 'TAX_INVOICE' ? 'Tax Invoice' : 'Credit Note';
    const intra = invoice.igstTotal === 0;
    const rows = lines
      .map(
        (line, i) => `<tr><td>${i + 1}</td><td>${esc(line.description)}<br><small>${esc(line.sku)}</small></td><td>${esc(line.hsnCode ?? '')}</td>
<td class="n">${line.quantity}</td><td class="n">${money(line.taxable)}</td><td class="n">${(line.rateBps / 100).toFixed(2)}%</td>
${intra ? `<td class="n">${money(line.cgst)}</td><td class="n">${money(line.sgst)}</td>` : `<td class="n">${money(line.igst)}</td>`}
<td class="n">${money(line.total)}</td></tr>`,
      )
      .join('');
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(title)} ${esc(invoice.number)}</title>
<style>body{font:13px/1.5 system-ui,sans-serif;color:#111;max-width:900px;margin:32px auto;padding:0 16px}
h1{font-size:20px;margin:0}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border-bottom:1px solid #ddd;padding:6px;text-align:left;vertical-align:top}
.n{text-align:right;white-space:nowrap}.grid{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:16px}small{color:#666}
.totals td{border:none}.totals tr:last-child td{font-weight:700;border-top:2px solid #111}@media print{body{margin:0}}</style></head><body>
<h1>${esc(title)}</h1><div>No. <strong>${esc(invoice.number)}</strong> · Date ${invoice.issuedAt.toISOString().slice(0, 10)} · Order ${esc(invoice.order.number)}</div>
<div class="grid"><div><strong>${esc(invoice.sellerName)}</strong><br>${esc(invoice.sellerAddress)}<br>State: ${esc(invoice.sellerState)}<br>GSTIN: ${esc(invoice.sellerGstin || 'Not registered')}</div>
<div><strong>Bill / ship to</strong><br>${esc(invoice.buyerName)}<br>${esc(buyer.line1)} ${esc(buyer.line2 ?? '')}<br>${esc(buyer.city)} ${esc(buyer.pincode)}<br>Place of supply: ${esc(invoice.placeOfSupply)}</div></div>
<table><thead><tr><th>#</th><th>Item</th><th>HSN</th><th class="n">Qty</th><th class="n">Taxable (₹)</th><th class="n">GST</th>
${intra ? '<th class="n">CGST (₹)</th><th class="n">SGST (₹)</th>' : '<th class="n">IGST (₹)</th>'}<th class="n">Amount (₹)</th></tr></thead><tbody>${rows}</tbody></table>
<table class="totals"><tbody><tr><td></td><td class="n">Taxable value</td><td class="n">${money(invoice.taxableTotal)}</td></tr>
${intra ? `<tr><td></td><td class="n">CGST</td><td class="n">${money(invoice.cgstTotal)}</td></tr><tr><td></td><td class="n">SGST</td><td class="n">${money(invoice.sgstTotal)}</td></tr>` : `<tr><td></td><td class="n">IGST</td><td class="n">${money(invoice.igstTotal)}</td></tr>`}
<tr><td></td><td class="n">Shipping and other charges</td><td class="n">${money(invoice.chargesTotal)}</td></tr>
<tr><td></td><td class="n">${invoice.type === 'TAX_INVOICE' ? 'Invoice total' : 'Credit total'}</td><td class="n">₹${money(invoice.grandTotal)}</td></tr></tbody></table>
<p><small>Payment method: ${esc(invoice.order.paymentMethod)}. This is a computer-generated document and does not need a signature.</small></p></body></html>`;
  }

  private async create(
    tx: Tx,
    type: 'TAX_INVOICE' | 'CREDIT_NOTE',
    order: { id: string; shippingAddress: Prisma.JsonValue; placeOfSupply: string },
    lines: InvoiceLine[],
    charges: number,
    grandTotal: number,
    refundId: string | null,
  ): Promise<Invoice> {
    const store = await this.settings.get('store');
    const address = order.shippingAddress as AddressSnapshot;
    const sum = (key: 'taxable' | 'cgst' | 'sgst' | 'igst') => lines.reduce((total, line) => total + line[key], 0);
    return tx.invoice.create({
      data: {
        number: await nextInvoiceNumber(tx, type),
        type,
        orderId: order.id,
        refundId,
        sellerName: store.legalName || store.storeName,
        sellerGstin: store.gstin,
        sellerAddress: store.address,
        sellerState: store.state,
        buyerName: address.name ?? '',
        buyerAddress: order.shippingAddress as Prisma.InputJsonValue,
        placeOfSupply: order.placeOfSupply,
        lines: lines as unknown as Prisma.InputJsonValue,
        taxableTotal: sum('taxable'),
        cgstTotal: sum('cgst'),
        sgstTotal: sum('sgst'),
        igstTotal: sum('igst'),
        chargesTotal: charges,
        grandTotal,
      },
    });
  }
}
