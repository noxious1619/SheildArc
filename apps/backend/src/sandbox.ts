import type { FastifyReply } from 'fastify';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

/** Serves a file from `<root>/<site>/`. Read only, and never anything outside that folder. */
export async function serveSandbox(reply: FastifyReply, root: string, site: string, method: string, url: string): Promise<FastifyReply> {
  const notFound = () => reply.code(404).send({ error: 'not found' });
  if (method !== 'GET' && method !== 'HEAD') return notFound();
  let path: string;
  try { path = decodeURIComponent(url.split('?')[0]!); } catch { return notFound(); }
  const dir = resolve(root, site);
  const file = resolve(dir, `.${path.endsWith('/') ? `${path}index.html` : path}`);
  if (path.includes('\0') || !file.startsWith(dir + sep)) return notFound();
  try {
    const body = await readFile(file);
    return reply.type(MIME[extname(file).toLowerCase()] ?? 'application/octet-stream').send(body);
  } catch {
    return notFound();
  }
}
