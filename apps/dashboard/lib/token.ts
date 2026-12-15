// The parent's PIN token lives in sessionStorage: it dies with the tab. An expired token counts as no token.
export interface TokenStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const KEY = 'shieldarc.token';

export function createTokenStore(storage: TokenStorage | undefined, now: () => number = Date.now) {
  return {
    get(): string | null {
      try {
        const raw = storage?.getItem(KEY);
        if (!raw) return null;
        const saved = JSON.parse(raw) as { token?: unknown; expiresAt?: unknown };
        if (typeof saved.token !== 'string' || typeof saved.expiresAt !== 'string') return null;
        const expires = Date.parse(saved.expiresAt);
        return Number.isFinite(expires) && now() < expires ? saved.token : null;
      } catch {
        return null;
      }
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
      storage?.setItem(KEY, JSON.stringify({ token, expiresAt }));
    },
    clear(): void {
      storage?.removeItem(KEY);
    },
  };
}

/** The app's store. `window` doesn't exist while rendering on the server, so this looks it up on every call. */
export const tokenStore = {
  get: () => createTokenStore(typeof window === 'undefined' ? undefined : window.sessionStorage).get(),
  set: (token: string, expiresAt: string) => createTokenStore(typeof window === 'undefined' ? undefined : window.sessionStorage).set(token, expiresAt),
  expiresAt: () => createTokenStore(typeof window === 'undefined' ? undefined : window.sessionStorage).expiresAt(),
  clear: () => createTokenStore(typeof window === 'undefined' ? undefined : window.sessionStorage).clear(),
};
