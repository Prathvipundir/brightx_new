import { toCsv } from './csv.js';

describe('toCsv', () => {
  it('quotes special characters and neutralises spreadsheet formulas', () => {
    const csv = toCsv([{ name: 'A, "B"', note: '=HYPERLINK("x")', amount: -12.5, at: new Date('2026-01-01T00:00:00Z'), empty: null }]);
    expect(csv).toBe('name,note,amount,at,empty\r\n"A, ""B""","\'=HYPERLINK(""x"")",-12.5,2026-01-01T00:00:00.000Z,\r\n');
  });
  it('uses the given columns', () => expect(toCsv([{ a: 1, b: 2 }], ['b'])).toBe('b\r\n2\r\n'));
});
