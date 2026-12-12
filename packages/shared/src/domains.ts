import { z } from 'zod';

/** "https://user@WWW.Instagram.com:443/reels" → "instagram.com". Unparseable input is returned lowercased (and then fails DOMAIN_RE). */
export function normalizeDomain(input: string): string {
  const raw = input.trim().toLowerCase();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//.test(raw) ? raw : raw.startsWith('//') ? 'http:' + raw : 'http://' + raw;
  let host: string;
  try {
    host = new URL(withScheme).hostname;
  } catch {
    host = raw;
  }
  return host.replace(/^www\./, '').replace(/\.$/, '');
}

/** Exact domain or one of its subdomains. */
export function matchesDomain(host: string, domain: string): boolean {
  const h = normalizeDomain(host);
  const d = normalizeDomain(domain);
  return h === d || h.endsWith('.' + d);
}

export const DOMAIN_RE = /^(?=.{1,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** Any domain-ish input, normalized, then validated. Use for every `domain` field in the contract. */
export const domainSchema = z.string().max(2048).transform(normalizeDomain).pipe(z.string().regex(DOMAIN_RE, 'not a domain'));

export const dateKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');
