import type { ClientMsg } from '@shieldarc/shared';
import { classify, loadModel } from './classifier';
import { ocr } from './ocr';
import { createSocket } from './socket';

const BACKEND_WS = 'ws://127.0.0.1:4000/ws';
let meta = { policyVersion: 0, dnrRuleCount: 0 };

// Offscreen documents only get chrome.runtime, so this page relays between the backend socket and the SW.
const relay = (m: unknown) => chrome.runtime.sendMessage(m).catch(() => {});
const sock = createSocket(
  BACKEND_WS,
  (msg) => relay({ type: 'sa:server', msg }),
  (connected) => relay({ type: 'sa:status', connected }),
  { policyVersion: () => meta.policyVersion, dnrRuleCount: () => meta.dnrRuleCount },
);

chrome.runtime.onMessage.addListener((m: { type?: string; msg?: ClientMsg; meta?: typeof meta; urls?: string[]; src?: string }, s, respond) => {
  if (m?.type === 'sa:send' && m.msg) respond({ sent: sock.send(m.msg) });
  else if (m?.type === 'sa:classifyImgs' && s.id === chrome.runtime.id && !s.tab && Array.isArray(m.urls)) {
    void Promise.all(m.urls.map((u) => classify(String(u)))).then((results) => respond({ results }));
    return true;
  }
  else if (m?.type === 'sa:ocr' && s.id === chrome.runtime.id && !s.tab && typeof m.src === 'string') {
    void ocr(m.src).then(respond);
    return true;
  }
  else if (m?.type === 'sa:meta' && m.meta) {
    const applied = m.meta.policyVersion !== meta.policyVersion;
    meta = m.meta;
    if (applied) sock.heartbeat(); // rules for a new version are live: tell the backend now, not at the next 10 s beat
  }
});

chrome.runtime.sendMessage({ type: 'sa:getMeta' })
  .then((r?: typeof meta) => { if (r) meta = r; })
  .catch(() => {});

// Load the model when the document starts (cold load ~4 s, D45); images that arrive earlier stay blurred until it's ready.
void loadModel().catch((e) => console.error('[ShieldArc] model load failed', e));
