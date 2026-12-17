import { describe, expect, it } from 'vitest';
import { formatPrice } from './currency.js';
import { parseList, slugify } from './string.js';

describe('formatPrice', () => {
  it('formats minor units as currency', () => {
    expect(formatPrice(129900)).toBe('$1,299.00');
  });

  it('respects currencies without minor units', () => {
    expect(formatPrice(1500, 'JPY', 'en-US')).toBe('¥1,500');
  });
});

describe('slugify', () => {
  it('strips accents and punctuation', () => {
    expect(slugify('  Crème Brûlée & Co.  ')).toBe('creme-brulee-co');
  });
});

describe('parseList', () => {
  it('splits and trims comma-separated values', () => {
    expect(parseList(' a, b ,,c ')).toEqual(['a', 'b', 'c']);
    expect(parseList(undefined)).toEqual([]);
  });
});
