import { toText } from '../common/utils/text.js';

/** RFC 4180 CSV with formula-injection protection for spreadsheet apps (pure). */
export function toCsv(rows: Record<string, unknown>[], columns?: string[]): string {
  const headers = columns ?? (rows[0] ? Object.keys(rows[0]) : []);
  const cell = (value: unknown): string => {
    if (value === null || value === undefined) return '';
    let text = toText(value);
    // Cells starting with = + - @ are treated as formulas by Excel/Sheets.
    if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [headers.join(','), ...rows.map((row) => headers.map((h) => cell(row[h])).join(','))].join('\r\n') + '\r\n';
}
