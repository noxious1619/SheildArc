import { createServer } from 'node:net';

/**
 * The ports at or above 1024 that fetch() refuses (WHATWG Fetch "bad port" list). Windows can be set to hand
 * these out for `listen(0)` (its dynamic range then starts at 1024), so a test server must never use one.
 */
export const FETCH_BAD_PORTS: ReadonlySet<number> = new Set([
  1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080,
]);

/** A free loopback port that fetch() will connect to. Use it instead of port 0 for any server a test fetches. */
export async function fetchablePort(): Promise<number> {
  for (;;) {
    const probe = createServer();
    await new Promise<void>((r) => probe.listen(0, '127.0.0.1', r));
    const { port } = probe.address() as { port: number };
    await new Promise((r) => probe.close(r));
    if (!FETCH_BAD_PORTS.has(port)) return port;
  }
}
