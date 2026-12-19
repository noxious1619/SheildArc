import { expect, test } from 'vitest';
import { FETCH_BAD_PORTS, fetchablePort } from './fetchablePort';

// Why this exists: on a machine whose dynamic port range starts low (this one: 1024–15000), `listen(0)`
// sometimes gets a port that fetch() refuses ("bad port"), and the test fails as "Local AI Engine Offline".
test('fetch() really refuses every port on the list, before any connection', async () => {
  for (const port of FETCH_BAD_PORTS) {
    const err = await fetch(`http://127.0.0.1:${port}/`).then(() => null, (e: Error & { cause?: Error }) => e);
    expect(err?.cause?.message, String(port)).toBe('bad port');
  }
});

test('fetchablePort gives a free port that fetch() will use', async () => {
  for (let i = 0; i < 50; i++) {
    const port = await fetchablePort();
    expect(port).toBeGreaterThan(1023);
    expect(FETCH_BAD_PORTS.has(port)).toBe(false);
  }
});
