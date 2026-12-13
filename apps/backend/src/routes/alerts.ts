import { alertSourceSchema, severitySchema } from '@shieldarc/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { listAlerts } from '../alertsStore';
import type { Ctx } from './context';

const query = z.object({
  severity: severitySchema.optional(), source: alertSourceSchema.optional(),
  q: z.string().max(200).optional(), limit: z.coerce.number().int().min(1).max(500).optional(),
});

export function alertRoutes(app: FastifyInstance, { db }: Ctx): void {
  app.get('/api/alerts', async (req) => listAlerts(db, query.parse(req.query)));
}
