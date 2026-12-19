import type { FastifyInstance } from 'fastify';
import { captionRequestSchema, memeRequestSchema, realityLensRequestSchema, superviseRequestSchema } from '@shieldarc/shared';
import { ruleBarBodySchema, runRuleBar } from '../ai/ruleBar';
import { runSupervisor } from '../ai/supervisor';
import { runCaption } from '../ai/caption';
import { runMeme } from '../ai/meme';
import { runRealityLens } from '../ai/realityLens';
import type { Ctx } from './context';

export function aiRoutes(app: FastifyInstance, { db, auth }: Ctx): void {
  // 🔒 parent-only (it uses the GPU, and it reads the policy). Returns a proposal; it never writes the policy.
  app.post('/api/ai/rule-bar', { onRequest: auth }, async (req, reply) => {
    const { text } = ruleBarBodySchema.parse(req.body);
    const r = await runRuleBar(db, text);
    return reply.code(r.status).send(r.body);
  });

  // No PIN token: the extension calls this for every new chatbot message. CORS and the WebSocket origin check
  // already restrict browser callers to the extension and the dashboard. It returns a verdict and writes nothing.
  app.post('/api/ai/supervise', async (req, reply) => {
    const r = await runSupervisor(superviseRequestSchema.parse(req.body));
    return reply.code(r.status).send(r.body);
  });

  // Task 6.6. No PIN token, like the Supervisor: the extension's compose-page script calls it with the caption only
  // (never the photo). It returns a verdict and a rewrite, and writes nothing.
  app.post('/api/ai/caption', async (req, reply) => {
    const r = await runCaption(captionRequestSchema.parse(req.body));
    return reply.code(r.status).send(r.body);
  });

  // Task 6.4. No PIN token: the extension's Reality Lens script sends the page's visible text when the child asks
  // for a check. It returns findings anchored on real page words, and writes nothing.
  app.post('/api/ai/reality-lens', async (req, reply) => {
    const r = await runRealityLens(realityLensRequestSchema.parse(req.body));
    return reply.code(r.status).send(r.body);
  });

  // Task 6.5 (Meme Shield). No PIN token: the extension sends the OCR text of an image NSFWJS called safe (never
  // the image). It returns a verdict and the keyword baseline's hits, and writes nothing.
  app.post('/api/ai/meme', async (req, reply) => {
    const r = await runMeme(memeRequestSchema.parse(req.body));
    return reply.code(r.status).send(r.body);
  });
}
