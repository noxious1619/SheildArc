import { getState, setAiEngineOnline } from '../system';
import { warmUp } from './client';
import { LLM_BASE_URL, LLM_MODEL, LLM_URL_ALLOWED } from './config';

const CHECK_TIMEOUT_MS = 2000;

/** Online means: the server answers 200 on /models and our model is in its list. */
async function check(): Promise<boolean> {
  if (!LLM_URL_ALLOWED) return false;
  try {
    const res = await fetch(`${LLM_BASE_URL}/models`, { signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
    if (res.status !== 200) return false;
    const ids = ((await res.json()) as { data?: Array<{ id?: unknown }> }).data?.map((m) => m.id) ?? [];
    return ids.includes(LLM_MODEL) || ids.includes(`${LLM_MODEL}:latest`);
  } catch {
    return false;
  }
}

/**
 * Pings the model server every 15 s so the Task 7.1 drill sees `aiEngineOnline` go false within 15 s of
 * killing Ollama, and recover without a backend restart. `onChange` runs only when the value flips.
 *
 * Online means **ready**: when the server comes back, the model still has to load (about 9 s for 7b after an
 * Ollama restart), and a call in that window times out. So coming back runs the warm-up first, and `warmUp()`
 * sets the flag only once the model has answered. A failed warm-up stays offline and the next check tries again;
 * no second check starts while a warm-up is still running.
 */
export function startLlmHealth({ intervalMs = 15_000, onChange }: { intervalMs?: number; onChange: () => void }): () => void {
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      const was = getState().aiEngineOnline;
      if (!(await check())) {
        if (was) { setAiEngineOnline(false); onChange(); }
        return;
      }
      if (was) return;
      await warmUp(); // sets aiEngineOnline: true only if the model answered
      if (getState().aiEngineOnline) onChange();
    } finally {
      busy = false;
    }
  }, intervalMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
