import { slugify } from '@brightxstain/shared';

/**
 * Returns `base` slugified, or `base-2`, `base-3`... when taken.
 * `exists` checks a candidate against the database (excluding the record being edited).
 */
export async function uniqueSlug(base: string, exists: (slug: string) => Promise<boolean>): Promise<string> {
  const root = slugify(base) || 'item';
  let candidate = root;
  for (let suffix = 2; await exists(candidate); suffix += 1) {
    candidate = `${root}-${suffix}`;
  }
  return candidate;
}
