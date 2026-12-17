/**
 * Serialises structured data for a <script type="application/ld+json"> tag.
 * Escapes `<` so content (product names, descriptions) cannot close the script.
 */
export function jsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
