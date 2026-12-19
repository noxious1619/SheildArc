/** Read from the environment once, when the module loads. */
export const LLM_BASE_URL = (process.env.LLM_BASE_URL ?? 'http://127.0.0.1:11434/v1').replace(/\/+$/, '');
/** D46: qwen2.5:7b, with qwen2.5:3b as the fallback (set LLM_MODEL). */
export const LLM_MODEL = process.env.LLM_MODEL ?? 'qwen2.5:7b';

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);

export function isLoopbackUrl(url: string): boolean {
  try {
    return LOOPBACK.has(new URL(url).hostname.replace(/^\[|\]$/g, ''));
  } catch {
    return false;
  }
}

/**
 * "Offline always" is a hard rule: a model URL that leaves this machine is refused, and every
 * call in `client.ts` and `health.ts` fails as offline without sending anything.
 */
export const LLM_URL_ALLOWED = isLoopbackUrl(LLM_BASE_URL);
if (!LLM_URL_ALLOWED) {
  console.error(`LLM_BASE_URL must point at this machine (127.0.0.1, localhost or ::1); the local AI engine is disabled.`);
}
