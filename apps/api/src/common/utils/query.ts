import { BadRequestException } from '@nestjs/common';
import { toText } from './text.js';

export type SortOrder = 'asc' | 'desc';
export type OrderBy = Record<string, unknown>;

/**
 * Turns `-createdAt,name` into a Prisma `orderBy` array, accepting only the
 * listed fields. Dotted fields (`brand.name`) become nested orderBy objects.
 * Always appends `id` as a tiebreaker so pagination is stable.
 */
export function parseSort(
  sort: string | undefined,
  allowed: readonly string[],
  fallback: string = '-createdAt',
): OrderBy[] {
  const spec = sort?.trim() ? sort : fallback;
  const orderBy: OrderBy[] = [];
  for (const raw of spec.split(',')) {
    const descending = raw.startsWith('-');
    const field = descending ? raw.slice(1) : raw;
    if (!allowed.includes(field)) {
      throw new BadRequestException(
        `Cannot sort by "${field}". Allowed: ${allowed.join(', ')}`,
      );
    }
    const direction: SortOrder = descending ? 'desc' : 'asc';
    orderBy.push(
      field
        .split('.')
        .reverse()
        .reduce<unknown>((inner, key) => ({ [key]: inner }), direction) as OrderBy,
    );
  }
  orderBy.push({ id: 'asc' });
  return orderBy;
}

/** Case-insensitive `contains` across several string fields. */
export function searchAny(q: string | undefined, fields: string[]): { OR: OrderBy[] } | undefined {
  const term = q?.trim();
  if (!term) return undefined;
  return {
    OR: fields.map((field) =>
      field
        .split('.')
        .reverse()
        .reduce<unknown>(
          (inner, key) => ({ [key]: inner }),
          { contains: term, mode: 'insensitive' },
        ) as OrderBy,
    ),
  };
}

/** Prisma `createdAt` style range filter from optional from/to dates (to is end-of-day inclusive). */
export function dateRange(from?: Date, to?: Date): { gte?: Date; lte?: Date } | undefined {
  if (!from && !to) return undefined;
  const range: { gte?: Date; lte?: Date } = {};
  if (from) range.gte = from;
  if (to) {
    const end = new Date(to);
    // A bare date (midnight UTC) means "the whole day".
    if (end.getUTCHours() === 0 && end.getUTCMinutes() === 0 && end.getUTCSeconds() === 0) {
      end.setUTCHours(23, 59, 59, 999);
    }
    range.lte = end;
  }
  return range;
}

/** Splits `a,b,c` query values (or repeated params) into a clean list. */
export function toList(value: unknown): string[] | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const items = (Array.isArray(value) ? value : toText(value).split(','))
    .map((item) => toText(item).trim())
    .filter(Boolean);
  return items.length ? items : undefined;
}
