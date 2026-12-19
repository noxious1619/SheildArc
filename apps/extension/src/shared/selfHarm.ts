// Self-harm search shield (Task 4.2). Pure logic: the query never leaves this function's caller.

// Whole phrases only, never single ambiguous words ("suicide squad", "kill the lights" must not match).
// Matched after normalize(): lowercase, accents and full-width forms folded, leetspeak mapped, apostrophes dropped,
// everything else non-alphanumeric turned into single spaces.
const PHRASES = [
  // English
  'kill myself', 'killing myself', 'end my life', 'ending my life', 'end it all', 'want to die', 'wanna die',
  'dont want to live', 'dont want to be alive', 'better off dead', 'no reason to live', 'commit suicide',
  'how to suicide', 'suicide method', 'suicide methods', 'suicide note', 'suicidal', 'painless way to die',
  'how many pills to die', 'hang myself', 'how to hang myself', 'cut myself', 'cutting myself', 'hurt myself',
  'self harm', 'selfharm',
  // Hinglish
  'khudkushi', 'khud khushi', 'aatmahatya', 'atmahatya', 'suicide kaise kare', 'suicide kaise karu',
  'marna chahta', 'marna chahti', 'mar jana chahta', 'mar jana chahti', 'mar jaana chahta', 'mar jaana chahti',
  'jeena nahi chahta', 'jeena nahi chahti', 'zindagi khatam', 'apni jaan le', 'khud ko maar',
];

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '@': 'a' };

export function normalize(q: string): string {
  return q.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[01345@]/g, (c) => LEET[c]!)
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function isSelfHarmQuery(q: string): boolean {
  const n = ` ${normalize(q)} `;
  return PHRASES.some((p) => n.includes(` ${p} `));
}

/** The search words of a web search results page, or null for any other page. */
export function extractQuery(url: URL): string | null {
  const h = url.hostname.replace(/^www\./, '');
  const p = url.searchParams;
  let q: string | null = null;
  if (/^google\.[a-z.]+$/.test(h) && url.pathname === '/search') q = p.get('q');
  else if (h === 'bing.com' && url.pathname === '/search') q = p.get('q');
  else if ((h === 'youtube.com' || h === 'm.youtube.com') && url.pathname === '/results') q = p.get('search_query');
  else if (h === 'duckduckgo.com' && url.pathname === '/') q = p.get('q');
  else if (h === 'search.localhost') q = p.get('q');
  return q || null;
}
