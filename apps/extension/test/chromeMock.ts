// Minimal in-memory chrome.storage for unit tests.
function area() {
  let data: Record<string, unknown> = {};
  return {
    async get(keys?: string | string[]) {
      if (keys === undefined) return structuredClone(data);
      const ks = typeof keys === 'string' ? [keys] : keys;
      return Object.fromEntries(ks.filter((k) => k in data).map((k) => [k, structuredClone(data[k])]));
    },
    async set(items: Record<string, unknown>) { data = { ...data, ...structuredClone(items) }; },
    async remove(k: string) { delete data[k]; },
    _reset() { data = {}; },
  };
}
export const chromeMock = { storage: { local: area(), session: area() } };
export function installChrome() {
  chromeMock.storage.local._reset();
  chromeMock.storage.session._reset();
  (globalThis as { chrome?: unknown }).chrome = chromeMock;
}
