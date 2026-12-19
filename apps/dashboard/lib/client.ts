import { createApi } from './api';
import { API_BASE } from './config';
import { tokenStore } from './token';

let onSignedOut: () => void = () => {};
/** The app sets this once (to "go to /unlock"). */
export function setSignedOutHandler(fn: () => void): void {
  onSignedOut = fn;
}

/** The dashboard's API client: real `fetch`, the real token store, and "401 → forget the token and go to /unlock". */
export const api = createApi({
  baseUrl: API_BASE,
  fetch: (input, init) => fetch(input, init),
  onUnauthorized: () => {
    tokenStore.clear();
    onSignedOut();
  },
});
