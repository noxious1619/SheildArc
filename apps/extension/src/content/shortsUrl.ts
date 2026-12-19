/** "/shorts/<id>" → "/watch?v=<id>"; null for anything else. */
export function shortsUrlToWatch(pathname: string): string | null {
  const m = /^\/shorts\/([A-Za-z0-9_-]{3,20})\/?$/.exec(pathname);
  return m ? `/watch?v=${m[1]}` : null;
}
