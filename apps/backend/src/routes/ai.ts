import type { FastifyInstance } from 'fastify';
import { ruleBarBodySchema, runRuleBar } from '../ai/ruleBar';
import type { Ctx } from './context';

export function aiRoutes(app: FastifyInstance, { db, auth }: Ctx): void {
  // 🔒 parent-only (it uses the GPU, and it reads the policy). Returns a proposal; it never writes the policy.
  app.post('/api/ai/rule-bar', { onRequest: auth }, async (req, reply) => {
    const { text } = ruleBarBodySchema.parse(req.body);
    const r = await runRuleBar(db, text);
    return reply.code(r.status).send(r.body);
  });
}
