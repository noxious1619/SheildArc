# 04 — Windows Account, Admin Split, Edge, Fail-Closed, Claim Wording

- **Date:** 2026-12-10
- **Deciders:** Lokesh, Dishant
- **Status:** Accepted. Policy behaviour must be confirmed in the [speed test](../plans/02-speed-test-checklist.md)
- **Resolves:** Q14–Q18 from [README](README.md#open-questions). **Supersedes** the Dev Mode definition in D17 ([03](03-tamper-offline-and-labels.md))

## D18 — Child uses a Standard Windows account (Q14)

- This is a setup requirement and gets stated in the pitch. An admin child can undo every lock.
- The demo may run on the dev account if moving Node/Ollama to a second account is messy. We say the requirement out loud either way.

## D19 — Backend never runs as admin; OS unlock is manual (Q15)

- **OS unlock** = run `unlock.ps1` as admin by hand. It calls `POST /api/system/graceful-pause`, removes the HKLM keys, then reloads `chrome://policy` / restarts Chrome.
- **Dev Mode (new definition)** = a PIN-protected dashboard toggle that **only pauses tamper alerts**. It needs no admin rights and doesn't touch the registry.
- Dev workflow: **don't apply `lock.ps1` on the dev machine while building.** With it applied, `chrome://extensions` (and its Reload button) is blocked. Apply it only for rehearsal and the demo.

## D20 — Edge is fully blocked (Q16)

- `lock.ps1` sets the Edge policy `URLBlocklist = ["*"]`, leaving Chrome as the only usable browser.
- Firefox / Brave are out of scope; say so openly.
- Side effects: PDFs and some Windows links open in Edge by default. Make Chrome the default browser and PDF handler on the child setup. `unlock.ps1` must remove the Edge key too, or our own Edge stays broken.

## D21 — Extension fails closed (Q17)

- The last `PolicyConfig` and unsent alerts live in `chrome.storage.local`.
- With the backend down: blur, site/Instagram blocks, timers and keyword self-harm checks keep working. Alerts queue and flush on reconnect.
- Ollama-backed features show "Local AI Engine Offline".

## D22 — Claim wording (Q18)

- Say **"Zero content uploaded: no raw images, chats or browsing history ever leave the laptop."** Don't say a bare "0 bytes uploaded".
- Production note: only small alert summaries would sync to a parent's phone.
- A single-laptop demo with no watcher on the backend is accepted.
- Design follow-up (Dishant): every "0 Bytes Uploaded" chip needs new wording. The X-Ray HUD counter must count something real: ShieldArc's own requests to non-localhost hosts (0 by design).

## D23 — Confirmed smaller rules

- Never claim removal is blocked in the local build.
- `DeveloperToolsAvailability` is **never** set (it would disable unpacked extensions).
- Every asset is local (model weights, tesseract.js worker + core + `eng.traineddata`, Plus Jakarta Sans `.woff2`, icons, pre-pulled Ollama models), plus one full 3-minute rehearsal in Airplane Mode.
- The service worker checks `chrome.offscreen.hasDocument()` on startup and on a periodic alarm, and recreates the document if it's missing.

## D24 — Ollama stays warm on stage

- Ollama unloads a model after **5 minutes idle by default** (`keep_alive`). The first Rule Bar / Supervisor call after a pause would then be a slow cold start in front of judges.
- ~~The backend sends `keep_alive: -1`~~ Ollama runs with `OLLAMA_KEEP_ALIVE=-1` (D29). The backend makes a warm-up call on startup and on **Reset Demo**.
- Rule Bar calls enforce the JSON schema of the policy patch ~~via Ollama's `format` field~~ via `response_format` on `/v1/chat/completions` (D29), so the output shape is enforced, not just requested.
