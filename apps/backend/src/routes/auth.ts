import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { checkPin } from '../auth';
import { PIN_RE } from '../pin';
import type { Ctx } from './context';

// A malformed PIN is a 400 and costs no attempt.
const body = z.object({ pin: z.string().regex(PIN_RE, '4 digits') });

export function authRoutes(app: FastifyInstance, { db, now }: Ctx): void {
  app.post('/api/auth/pin', async (req, reply) => {
    const r = checkPin(db, body.parse(req.body).pin, now());
    if (r.ok) return { token: r.token, expiresAt: r.expiresAt };
    return 'lockedUntil' in r
      ? reply.code(429).send({ lockedUntil: r.lockedUntil })
      : reply.code(401).send({ attemptsLeft: r.attemptsLeft });
  });
}
