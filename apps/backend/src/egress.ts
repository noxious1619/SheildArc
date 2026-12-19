/**
 * Counts the backend's own requests to anything that isn't this machine. It is what backs the
 * "zero content uploaded" counter (D22), so it must only ever count real egress. It sees `fetch`,
 * which is the only way the backend talks HTTP.
 */
const LOCAL = new Set(['127.0.0.1', 'localhost', '::1']);
let count = 0;
let original: typeof fetch | null = null;

export function countEgress(url: string): void {
  let host: string;
  try {
    host = new URL(url).hostname;
  } catch {
    return; // not an absolute URL: fetch can't send it anywhere
  }
  host = host.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  // `data:` and friends have no host. `*.localhost` are the sandbox pages, which resolve to loopback.
  if (!host || LOCAL.has(host) || host.endsWith('.localhost')) return;
  count++;
}

export const getEgressCount = (): number => count;

/** Wraps `globalThis.fetch` once, counting before it delegates. */
export function installEgressCounter(): void {
  if (original) return;
  const real = globalThis.fetch;
  original = real;
  globalThis.fetch = (input, init) => {
    countEgress(input instanceof Request ? input.url : String(input));
    return real(input, init);
  };
}

export function resetEgressForTests(): void {
  count = 0;
  if (original) globalThis.fetch = original;
  original = null;
}
