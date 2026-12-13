import type { FastifyInstance } from 'fastify';
import { exportLedger, verifyLedger } from '../ledger';
import type { Ctx } from './context';

export function ledgerRoutes(app: FastifyInstance, { db }: Ctx): void {
  app.get('/api/ledger', async () => exportLedger(db));
  app.get('/api/ledger/verify', async () => verifyLedger(db));
  app.get('/api/ledger/export', async (_req, reply) => {
    reply.header('content-disposition', 'attachment; filename="shieldarc-ledger.json"');
    return exportLedger(db);
  });
}
