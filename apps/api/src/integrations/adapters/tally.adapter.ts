import { IntegrationError, str, type AdapterContext, type IntegrationAdapter } from '../adapter.js';

export interface TallyVoucher {
  type: 'Sales' | 'Credit Note';
  number: string;
  date: Date;
  narration: string;
  partyLedger: string;
  /** All amounts in paise. */
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
  charges: number;
  total: number;
}

export const xml = (value: string) => value.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);
const amount = (paise: number) => (paise / 100).toFixed(2);
const tallyDate = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, '');

/**
 * Tally XML import of a sales voucher / credit note (pure, unit-tested).
 * Debits are negative with ISDEEMEDPOSITIVE=Yes, credits positive with No.
 * Any rounding difference goes to the round-off ledger so the voucher balances.
 */
export function voucherXml(v: TallyVoucher, ledgers: { sales: string; cgst: string; sgst: string; igst: string; charges: string; roundOff: string }, company: string): string {
  const sales = v.type === 'Sales';
  const credit = (ledger: string, paise: number) =>
    paise === 0
      ? ''
      : `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${xml(ledger)}</LEDGERNAME><ISDEEMEDPOSITIVE>${sales ? 'No' : 'Yes'}</ISDEEMEDPOSITIVE><AMOUNT>${amount(sales ? paise : -paise)}</AMOUNT></ALLLEDGERENTRIES.LIST>`;
  const roundOff = v.total - (v.taxable + v.cgst + v.sgst + v.igst + v.charges);
  const party = `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${xml(v.partyLedger)}</LEDGERNAME><ISDEEMEDPOSITIVE>${sales ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE><AMOUNT>${amount(sales ? -v.total : v.total)}</AMOUNT></ALLLEDGERENTRIES.LIST>`;
  return `<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME><STATICVARIABLES><SVCURRENTCOMPANY>${xml(company)}</SVCURRENTCOMPANY></STATICVARIABLES></REQUESTDESC><REQUESTDATA><TALLYMESSAGE xmlns:UDF="TallyUDF"><VOUCHER VCHTYPE="${v.type}" ACTION="Create"><DATE>${tallyDate(v.date)}</DATE><VOUCHERTYPENAME>${v.type}</VOUCHERTYPENAME><VOUCHERNUMBER>${xml(v.number)}</VOUCHERNUMBER><PARTYLEDGERNAME>${xml(v.partyLedger)}</PARTYLEDGERNAME><NARRATION>${xml(v.narration)}</NARRATION>${party}${credit(ledgers.sales, v.taxable)}${credit(ledgers.cgst, v.cgst)}${credit(ledgers.sgst, v.sgst)}${credit(ledgers.igst, v.igst)}${credit(ledgers.charges, v.charges)}${credit(ledgers.roundOff, roundOff)}</VOUCHER></TALLYMESSAGE></REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>`;
}

/** Reads Tally's import response counters (pure). */
export function parseImportResponse(body: string) {
  const num = (tag: string) => Number(new RegExp(`<${tag}>\\s*(-?\\d+)\\s*</${tag}>`, 'i').exec(body)?.[1] ?? 0);
  const lineErrors = [...body.matchAll(/<LINEERROR>([\s\S]*?)<\/LINEERROR>/gi)].map((m) => m[1]!.trim());
  return { created: num('CREATED'), altered: num('ALTERED'), errors: num('ERRORS'), exceptions: num('EXCEPTIONS'), lineErrors };
}

function serverUrl(ctx: AdapterContext): string {
  return ctx.require('serverUrl').replace(/\/+$/, '');
}

/**
 * TallyPrime via its built-in XML-over-HTTP server (F1 → Settings →
 * Connectivity → Client/Server: "Both", port 9000). The API must reach the
 * Tally machine (same network, VPN or a secure tunnel).
 */
export const tallyAdapter: IntegrationAdapter = {
  key: 'tally',
  name: 'TallyPrime',
  category: 'ACCOUNTING',
  description: 'Posts tax invoices as Sales vouchers and refunds as Credit Notes, with CGST/SGST/IGST ledgers.',
  docsUrl: 'https://help.tallysolutions.com/integrate-with-tallyprime/',
  sandbox: { supported: false, notes: 'Use a separate test company in TallyPrime (Educational mode works) and set its exact name below.' },
  fields: [
    { key: 'serverUrl', label: 'Tally server URL', type: 'url', required: true, placeholder: 'http://192.168.1.20:9000' },
    { key: 'company', label: 'Company name in Tally', type: 'text', required: true },
    { key: 'partyLedger', label: 'Customer (party) ledger', type: 'text', required: true, placeholder: 'Online Customers' },
    { key: 'salesLedger', label: 'Sales ledger', type: 'text', required: true, placeholder: 'Sales - Online' },
    { key: 'cgstLedger', label: 'CGST ledger', type: 'text', required: true, placeholder: 'Output CGST' },
    { key: 'sgstLedger', label: 'SGST ledger', type: 'text', required: true, placeholder: 'Output SGST' },
    { key: 'igstLedger', label: 'IGST ledger', type: 'text', required: true, placeholder: 'Output IGST' },
    { key: 'chargesLedger', label: 'Shipping & charges ledger', type: 'text', required: true, placeholder: 'Shipping Charges' },
    { key: 'roundOffLedger', label: 'Round-off ledger', type: 'text', required: true, placeholder: 'Round Off' },
    { key: 'autoPush', label: 'Post invoices automatically', type: 'boolean', help: 'Otherwise post them from Sync history or the order page.' },
  ],
  operations: [{ key: 'voucher.push', label: 'Post voucher', description: 'Imports one invoice or credit note into Tally.', manual: false }],
  async testConnection(ctx) {
    const company = ctx.require('company');
    const body = `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE><ID>CompanyList</ID></HEADER><BODY><DESC><STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT></STATICVARIABLES><TDL><TDLMESSAGE><COLLECTION NAME="CompanyList"><TYPE>Company</TYPE><FETCH>Name</FETCH></COLLECTION></TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>`;
    const res = await ctx.http<string>({ method: 'POST', url: serverUrl(ctx), headers: { 'Content-Type': 'text/xml' }, body, timeoutMs: 10_000 });
    const text = res.text;
    if (!/<ENVELOPE/i.test(text)) return { ok: false, message: 'The server answered, but not like TallyPrime (no XML envelope)' };
    const names = [...text.matchAll(/<COMPANY NAME="([^"]+)"/gi)].map((m) => m[1]!);
    const loaded = names.length ? names : [...text.matchAll(/<NAME[^>]*>([^<]+)<\/NAME>/gi)].map((m) => m[1]!);
    if (!loaded.some((n) => n.trim().toLowerCase() === company.toLowerCase())) {
      return { ok: false, message: `TallyPrime is reachable, but company "${company}" is not loaded. Loaded: ${loaded.join(', ') || 'none'}` };
    }
    return { ok: true, message: `Connected to TallyPrime, company "${company}" is loaded` };
  },
  async run(ctx, operation, input) {
    if (operation !== 'voucher.push') throw new IntegrationError(`Unknown operation ${operation}`, false);
    const voucher = input['voucher'] as TallyVoucher & { date: string };
    const body = voucherXml(
      { ...voucher, date: new Date(voucher.date), partyLedger: str(ctx.config['partyLedger']) || voucher.partyLedger },
      {
        sales: ctx.require('salesLedger'),
        cgst: ctx.require('cgstLedger'),
        sgst: ctx.require('sgstLedger'),
        igst: ctx.require('igstLedger'),
        charges: ctx.require('chargesLedger'),
        roundOff: ctx.require('roundOffLedger'),
      },
      ctx.require('company'),
    );
    const res = await ctx.http<string>({ method: 'POST', url: serverUrl(ctx), headers: { 'Content-Type': 'text/xml' }, body, timeoutMs: 20_000 });
    const result = parseImportResponse(res.text);
    if (result.errors > 0 || result.exceptions > 0 || result.created + result.altered === 0) {
      throw new IntegrationError(`Tally rejected ${voucher.number}: ${result.lineErrors.join('; ') || 'no voucher created'}`, false, undefined, result);
    }
    return { itemsTotal: 1, itemsSucceeded: 1, message: `${voucher.type} ${voucher.number} posted to Tally` };
  },
};
