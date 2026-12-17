import { createSign } from 'node:crypto';
import { IntegrationError, type AdapterContext } from './adapter.js';

interface ServiceAccount {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

const tokenCache = new Map<string, { token: string; expiresAt: number }>();

export function parseServiceAccount(json: string): ServiceAccount {
  let parsed: Partial<ServiceAccount>;
  try {
    parsed = JSON.parse(json) as Partial<ServiceAccount>;
  } catch {
    throw new IntegrationError('The service account key is not valid JSON', false);
  }
  if (!parsed.client_email || !parsed.private_key) {
    throw new IntegrationError('The service account key must contain client_email and private_key', false);
  }
  return parsed as ServiceAccount;
}

const b64url = (value: string | Buffer) => Buffer.from(value).toString('base64url');

/** Signed JWT assertion for the OAuth 2.0 JWT bearer grant (RFC 7523). Pure apart from the clock. */
export function serviceAccountAssertion(account: ServiceAccount, scope: string, now = Math.floor(Date.now() / 1000)): string {
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(
    JSON.stringify({ iss: account.client_email, scope, aud: account.token_uri ?? 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }),
  );
  const signature = createSign('RSA-SHA256').update(`${header}.${claims}`).sign(account.private_key);
  return `${header}.${claims}.${b64url(signature)}`;
}

/** Access token for a Google API scope, cached until shortly before expiry. */
export async function googleAccessToken(ctx: AdapterContext, serviceAccountJson: string, scope: string): Promise<string> {
  const account = parseServiceAccount(serviceAccountJson);
  const cacheKey = `${account.client_email}|${scope}`;
  const cached = tokenCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
  const response = await ctx.http<{ access_token: string; expires_in: number }>({
    method: 'POST',
    url: account.token_uri ?? 'https://oauth2.googleapis.com/token',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: serviceAccountAssertion(account, scope) }),
  });
  tokenCache.set(cacheKey, { token: response.data.access_token, expiresAt: Date.now() + response.data.expires_in * 1000 });
  return response.data.access_token;
}
