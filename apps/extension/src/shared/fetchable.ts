// Which image URLs a page may make the extension fetch (the extension's host permissions reach everywhere).

/** Loopback, private, link-local, CGNAT and unspecified addresses, plus *.localhost. Expects URL.hostname (normalised). */
export function isPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, '');
  if (h === 'localhost' || h.endsWith('.localhost')) return true;
  const v4 = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (h.startsWith('[')) {
    const v6 = h.slice(1, -1);
    if (v6 === '::' || v6 === '::1') return true;
    if (/^f[cd]/.test(v6) || /^fe[89ab]/.test(v6)) return true; // fc00::/7 unique-local, fe80::/10 link-local
    const mapped = v6.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/); // URL writes ::ffff:a.b.c.d this way
    if (mapped) {
      const n = (parseInt(mapped[1]!, 16) << 16) | parseInt(mapped[2]!, 16);
      return isPrivateHost([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.'));
    }
    return /^::ffff:/.test(v6);
  }
  return false;
}

/**
 * Only http(s) and inline images; a private or loopback address only when it is the page's own host (the sandbox
 * at *.localhost:4000, a router's own admin page), so a web page can't use us to reach local services.
 * shortcut: a public name that resolves to a private address (DNS rebinding) isn't caught; the fetch sends no
 * cookies and the page only ever learns a verdict.
 */
export function fetchable(url: string, pageHost: string): boolean {
  if (/^data:image\//i.test(url)) return true;
  let u: URL;
  try { u = new URL(url); } catch { return false; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
  return !isPrivateHost(u.hostname) || u.hostname.replace(/\.$/, '') === pageHost.replace(/\.$/, '');
}
