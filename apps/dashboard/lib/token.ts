// The parent's PIN token lives in sessionStorage: it dies with the tab. An expired token counts as no token.
// With `idleMs`, a token also counts as gone after that long without parent activity (`touch()`): Chrome's
// session restore brings sessionStorage back after a restart, so the 15-minute token alone could outlive
// the parent walking away (Lokesh's 21 Dec drill note). A token saved with no activity time counts as idle.
export interface TokenStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const KEY = 'shieldarc.token';

interface Saved { token?: unknown; expiresAt?: unknown; lastActive?: unknown }

export function createTokenStore(storage: TokenStorage | undefined, now: () => number = Date.now, idleMs?: number) {
  const read = (): { token: string; expiresAt: string; lastActive?: number } | null => {
    try {
      const raw = storage?.getItem(KEY);
      if (!raw) return null;
      const saved = JSON.parse(raw) as Saved;
      if (typeof saved.token !== 'string' || typeof saved.expiresAt !== 'string') return null;
      const expires = Date.parse(saved.expiresAt);
      if (!Number.isFinite(expires) || now() >= expires) return null;
      const lastActive = typeof saved.lastActive === 'number' ? saved.lastActive : undefined;
      if (idleMs !== undefined && (lastActive === undefined || now() - lastActive > idleMs)) return null;
      return { token: saved.token, expiresAt: saved.expiresAt, lastActive };
    } catch {
      return null;
    }
  };
  return {
    get(): string | null {
      return read()?.token ?? null;
    },
    /** Parent activity: pushes the idle limit back. Does nothing once the token is gone or idle. */
    touch(): void {
      const live = read();
      if (live) storage?.setItem(KEY, JSON.stringify({ token: live.token, expiresAt: live.expiresAt, lastActive: now() }));
    },
    /** When the saved token expires (ms since the epoch), whether or not it already has. */
    expiresAt(): number | null {
      try {
        const raw = storage?.getItem(KEY);
        const t = raw ? Date.parse((JSON.parse(raw) as { expiresAt?: string }).expiresAt ?? '') : NaN;
        return Number.isFinite(t) ? t : null;
      } catch {
        return null;
      }
    },
    set(token: string, expiresAt: string): void {
      storage?.setItem(KEY, JSON.stringify({ token, expiresAt, lastActive: now() }));
    },
    clear(): void {
      storage?.removeItem(KEY);
    },
  };
}

/** Signed-in parent with no clicks, keys or scrolling for this long → locked again. */
export const IDLE_MS = 5 * 60_000;

/** The app's store. `window` doesn't exist while rendering on the server, so this looks it up on every call. */
const app = () => createTokenStore(typeof window === 'undefined' ? undefined : window.sessionStorage, Date.now, IDLE_MS);
export const tokenStore = {
  get: () => app().get(),
  set: (token: string, expiresAt: string) => app().set(token, expiresAt),
  expiresAt: () => app().expiresAt(),
  touch: () => app().touch(),
  clear: () => app().clear(),
};
