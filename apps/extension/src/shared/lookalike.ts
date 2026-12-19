// Lookalike / phishing detection (Task 4.3). Pure logic, no network.

/** Brands children and seniors are phished with. Label → the real site shown in the banner. */
export const BRANDS: Readonly<Record<string, string>> = {
  google: 'google.com', gmail: 'gmail.com', youtube: 'youtube.com', paypal: 'paypal.com', instagram: 'instagram.com',
  facebook: 'facebook.com', whatsapp: 'whatsapp.com', snapchat: 'snapchat.com', discord: 'discord.com',
  roblox: 'roblox.com', epicgames: 'epicgames.com', steamcommunity: 'steamcommunity.com', netflix: 'netflix.com',
  microsoft: 'microsoft.com', outlook: 'outlook.com', apple: 'apple.com', icloud: 'icloud.com', amazon: 'amazon.com',
  flipkart: 'flipkart.com', paytm: 'paytm.com', phonepe: 'phonepe.com', sbi: 'sbi.co.in', onlinesbi: 'onlinesbi.sbi',
  hdfcbank: 'hdfcbank.com', icicibank: 'icicibank.com', axisbank: 'axisbank.com', linkedin: 'linkedin.com',
};

// Second-level suffixes, so google.co.in's site name is "google". shortcut: a short list, not the Public Suffix List; add entries when a real case needs one.
const SUFFIX2: ReadonlySet<string> = new Set(['co.in', 'net.in', 'org.in', 'gov.in', 'ac.in', 'co.uk', 'org.uk', 'com.au', 'co.jp', 'com.br', 'co.za', 'com.sg']);

// Cyrillic / Greek letters that render like Latin ones (Unicode confusables, the subset that matters for brand names).
const CONFUSABLE: Record<string, string> = {
  'а': 'a', 'с': 'c', 'е': 'e', 'һ': 'h', 'і': 'i', 'ј': 'j', 'ӏ': 'l', 'о': 'o', 'р': 'p', 'ԛ': 'q', 'ѕ': 's', 'ԝ': 'w', 'х': 'x', 'у': 'y',
  'α': 'a', 'ε': 'e', 'ι': 'i', 'κ': 'k', 'ν': 'v', 'ο': 'o', 'ρ': 'p', 'τ': 't', 'υ': 'u', 'χ': 'x',
  '0': 'o', '1': 'l', '3': 'e', '5': 's',
};

export function skeleton(label: string): string {
  return [...label.normalize('NFKD').replace(/\p{M}/gu, '')].map((c) => CONFUSABLE[c] ?? c).join('')
    .replace(/rn/g, 'm').replace(/vv/g, 'w');
}

/** RFC 3492 decode of one label ("xn--…" or plain). Browsers give hostnames in punycode and have no API to decode them. */
export function punycodeToUnicode(label: string): string | null {
  if (!label.startsWith('xn--')) return label;
  const input = label.slice(4);
  const d = input.lastIndexOf('-');
  const out = d > 0 ? [...input.slice(0, d)].map((c) => c.codePointAt(0)!) : [];
  let n = 128, i = 0, bias = 72;
  for (let p = d > 0 ? d + 1 : 0; p < input.length;) {
    const oldi = i;
    for (let w = 1, k = 36; ; k += 36) {
      if (p >= input.length) return null;
      const c = input.charCodeAt(p++);
      const digit = c - 48 < 10 ? c - 22 : c - 97 < 26 ? c - 97 : 36;
      if (digit >= 36) return null;
      i += digit * w;
      const t = k <= bias ? 1 : k >= bias + 26 ? 26 : k - bias;
      if (digit < t) break;
      w *= 36 - t;
      if (i > 0x10ffff * 64) return null;
    }
    const len = out.length + 1;
    let delta = oldi === 0 ? Math.floor((i - oldi) / 700) : (i - oldi) >> 1;
    delta += Math.floor(delta / len);
    let k = 0;
    for (; delta > 455; k += 36) delta = Math.floor(delta / 35);
    bias = Math.floor(k + (36 * delta) / (delta + 38));
    n += Math.floor(i / len);
    i %= len;
    if (n > 0x10ffff) return null;
    out.splice(i++, 0, n);
  }
  return String.fromCodePoint(...out);
}

// Own keys only: `in` would also match "constructor" or "toString" from Object.prototype.
const isBrand = (label: string) => Object.hasOwn(BRANDS, label);
// Where brands really live: .com/.net/.org or a country domain (google.de, amazon.co.uk). Anything else (paypal.xyz) is suspect.
// shortcut: a brand's official site on a gTLD outside this list would need its exact domain in BRANDS (as onlinesbi.sbi).
const OFFICIAL_TLD = /^(?:com|net|org|[a-z]{2}|(?:co|com|net|org|gov|ac)\.[a-z]{2})$/;

function distance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length]!;
}

// Short brand names only match exact lookalikes (an edit away from "sbi" or "paytm" is just another word).
const maxEdits = (brand: string) => (brand.length <= 5 ? 0 : brand.length <= 8 ? 1 : 2);

/** The brand a name imitates, or undefined. `raw` is the label as typed (to tell the real brand from a homoglyph of it). */
function imitated(raw: string): string | undefined {
  const s = skeleton(raw);
  for (const [brand, site] of Object.entries(BRANDS)) {
    if (raw === brand) continue; // the exact name, judged by its TLD in lookalikeOf
    if (s === brand || (brand.length > 5 && distance(s, brand) <= maxEdits(brand))) return site;
  }
  return undefined;
}

/** The real site a host imitates, or null. The brand's own domains and their subdomains return null. */
export function lookalikeOf(host: string): string | null {
  const h = host.toLowerCase().replace(/\.$/, '');
  if (!h || /^[\d.]+$/.test(h) || h.includes(':')) return null;
  const labels: string[] = [];
  for (const l of h.split('.')) {
    const u = punycodeToUnicode(l);
    if (u === null) return null;
    labels.push(u);
  }
  const suffixLen = labels.length >= 3 && SUFFIX2.has(labels.slice(-2).join('.')) ? 2 : 1;
  if (labels.length <= suffixLen) return null;
  const name = labels[labels.length - suffixLen - 1]!;
  const suffix = labels.slice(-suffixLen).join('.');
  if (isBrand(name)) {
    // The brand's own name: real on its usual TLDs (amazon.in, mail.google.com), a lookalike on others (paypal.xyz).
    return OFFICIAL_TLD.test(suffix) || `${name}.${suffix}` === BRANDS[name] ? null : BRANDS[name]!;
  }

  const byName = imitated(name) ?? name.split('-').filter((t) => t.length > 2).map((t) => (isBrand(t) ? BRANDS[t] : imitated(t))).find(Boolean);
  if (byName) return byName;
  // paypal.com.verify-account.net: a brand name used as a subdomain of someone else's site.
  // shortcut: also flags a brand's own pages on shared hosts (paypal.github.io); the banner needs a password field unless strict, add an allowlist if one shows up.
  const sub = labels.slice(0, -suffixLen - 1).find(isBrand);
  return sub ? BRANDS[sub]! : null;
}
