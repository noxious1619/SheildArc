// Loopback only: the dashboard never talks to anything but the local backend.
const DEFAULT_API_BASE = 'http://127.0.0.1:4000';
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

function pickBase(value: string | undefined): string {
  if (!value) return DEFAULT_API_BASE;
  try {
    if (LOOPBACK.has(new URL(value).hostname)) return value.replace(/\/+$/, '');
  } catch {
    /* falls through to the error below */
  }
  console.error('NEXT_PUBLIC_API_BASE must point at this machine (127.0.0.1, localhost or ::1); using the default.');
  return DEFAULT_API_BASE;
}

export const API_BASE = pickBase(process.env.NEXT_PUBLIC_API_BASE);
export const WS_URL = `${API_BASE.replace(/^http/, 'ws')}/ws`;
