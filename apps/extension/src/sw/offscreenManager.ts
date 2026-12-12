let creating: Promise<void> | null = null;

/** Keeps exactly one offscreen document alive (it owns the backend WebSocket and, later, the local AI models). */
export async function ensureOffscreen(): Promise<void> {
  if (await chrome.offscreen.hasDocument()) return;
  creating ??= chrome.offscreen.createDocument({
    url: 'offscreen.html',
    reasons: [chrome.offscreen.Reason.WORKERS],
    justification: 'Local AI + backend socket',
  }).finally(() => { creating = null; });
  await creating;
}
