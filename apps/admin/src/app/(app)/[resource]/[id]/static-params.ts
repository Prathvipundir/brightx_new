import { RESOURCE_KEYS } from '@/lib/resources/keys';

/**
 * Records live in the API, so there is nothing to prerender per record. One placeholder per
 * resource satisfies the build; real ids render on demand and load their data client-side.
 */
export function sampleParams() {
  return RESOURCE_KEYS.map((resource) => ({ resource, id: '_' }));
}
