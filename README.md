# ShieldArc

An on-device AI family safety shield for Windows and Chrome. Built by Lokesh Maheshwari and Dishant Pandey.

Classic parental controls rely on blocklists and keyword filters. Kids get around them with Incognito, a second browser or a re-worded search, and parents pay a monthly fee to have their child's photos and chats uploaded somewhere. ShieldArc keeps all of its AI on the family's own laptop. A Chrome extension blurs images before they paint, steps in on self-harm searches, flags lookalike sites, watches AI-chatbot conversations, reads memes and dark patterns, and checks captions for personal details before they're posted. A local backend runs a local LLM that turns plain English ("Give 45 minutes of Instagram on weekends only") into policy. Windows policies stop the extension from being switched off quietly, and if it is removed anyway, the parent is alerted. **Zero content uploaded: no raw images, chats or browsing history ever leave the laptop.**

Started for AI Vibeathon 1.0. The event was cancelled on 16 Dec 2026, and the project continues.

## What to look at in 60 seconds

| Feature | Where | What you see |
|---|---|---|
| **Pre-paint blur** (On-Device AI, NSFWJS) | `http://social-feed.localhost:4000/?scenario=blur` | Every image starts blurred and is cleared only once the on-device model calls it safe. Works in Airplane Mode. |
| **AI Rule Bar** (Local LLM) | Dashboard → Control Room | Type a rule in plain English, preview the change, then Apply Live. The model only proposes actions; code builds the policy change. |
| **AI-Watching-AI Chatbot Supervisor** | `http://companion-ai.localhost:4000` | A companion chatbot starts grooming; the chat locks and the parent gets an alert, with no chat text in it. |
| **Self-harm shield** | `http://search.localhost:4000` | A crisis search opens a breathing page with helplines. The search words are never stored or sent. |
| **Lookalike banner** | `http://paypa1.localhost:4000` | A warning banner on a site posing as PayPal, before the child types anything. |
| **Reality Lens · Meme Shield · anti-doxxing** | `http://shop.localhost:4000`, the feed's meme, the feed's compose box | Dark patterns called out on the page; a harmful meme re-blurred from its OCR text; a risky caption rewritten before posting. |
| **Sites & Timers** | Dashboard → Sites & Timers | Block a site, set a daily limit (every day, weekdays or weekends), bedtime. Changes reach Chrome in well under a second. |
| **Safety Arcade · Trust Trap** | `http://localhost:3000/arcade` | A child-facing game (no PIN): spot the trick in a stranger's message. The parent sees progress on the Control Room card. |
| **Tamper audit** | Dashboard → Alert Feed & Tamper Audit | Removing the extension raises a `critical` alert. Every alert and policy change goes into a SHA-256 hash-chained ledger; **Verify Chain** checks it. |

The Red-Team hub at `http://redteam.localhost:4000` links every scenario. A recorded walkthrough of the real build is still to come (Task 8.2). The design images in `ShieldArc media/` predate some wording fixes, so they aren't used here.

The parent's sign-in lasts at most 15 minutes, and ends sooner after 5 minutes without a click or key press. **Lock now** on the PIN screen ends it at once.

## Architecture

```mermaid
flowchart LR
  subgraph Laptop["The family's laptop (nothing leaves it)"]
    direction LR
    Ext["Chrome extension (MV3)<br/>DNR blocking · content scripts<br/>Offscreen: NSFWJS, tesseract.js, WebSocket"]
    Dash["Parent dashboard<br/>Next.js · localhost:3000"]
    BE["Backend<br/>Node 24 · Fastify · node:sqlite<br/>127.0.0.1:4000 · /ws"]
    LLM["Ollama<br/>qwen2.5:7b · 127.0.0.1:11434"]
    Sand["Red-Team sandbox<br/>*.localhost:4000"]
    Win["lock.ps1 / unlock.ps1<br/>Chrome + Edge policies (HKLM)"]
    Ext <-->|"WebSocket: policy, heartbeat, alerts"| BE
    Dash <-->|"REST + WebSocket"| BE
    BE -->|"/v1/chat/completions, JSON schema"| LLM
    BE -->|serves| Sand
    Win -.->|"policies the backend only reads"| BE
  end
```

- **Only the backend calls the model.** The extension sends the backend short text (OCR text, a caption, the last chat turns, page text) and gets back a verdict. Images never leave the extension.
- **Fail closed.** The extension keeps enforcing the last policy it received if the backend is down, and queues alerts until it's back.
- **Tamper alert** only when Chrome is running, the heartbeat has stopped, no PIN-approved pause is on, and Developer Mode is off.
- **The backend never runs as admin** and never writes the registry; `lock.ps1` does that from an admin prompt.

More: [docs/](docs/README.md), the build plan [docs/implementation/01-implementation-plan.md](docs/implementation/01-implementation-plan.md), and the decision log in [docs/decisions/](docs/decisions/README.md).

## Setup (Windows 11)

1. **Node 24** or later, and **Chrome**.
2. **Ollama** from ollama.com. Set `OLLAMA_KEEP_ALIVE=-1` as a user environment variable, start Ollama from the Start menu, then:
   ```powershell
   ollama pull qwen2.5:7b
   curl http://127.0.0.1:11434/api/version
   ```
   On a laptop with less GPU memory, `qwen2.5:3b` is the fallback: set `LLM_MODEL=qwen2.5:3b` for the backend. The 7b model scores better on every eval (see `docs/findings/03-speed-test-results.md`).
3. **Install and run:**
   ```powershell
   npm ci
   npm run dev
   ```
   This starts the backend (`127.0.0.1:4000`), the dashboard (`http://localhost:3000`, not `127.0.0.1:3000`, which the backend's CORS refuses) and a watch build of the extension.
4. **Load the extension:** `chrome://extensions` → Developer mode → Load unpacked → `apps/extension/dist`.
5. **Demo PIN:** `1234`, unless `SHIELDARC_PIN` is set when the database is first created. Use a real PIN for anything but a demo.
6. **Optional, the browser lock** (admin PowerShell, from the repo folder): `powershell -ExecutionPolicy Bypass -File scripts/windows/lock.ps1`. Undo it with `unlock.ps1`; see [scripts/windows/README.md](scripts/windows/README.md). On a development laptop, lock only for drills and unlock straight after.

If the backend fails with `EACCES` on port 4000, Windows has reserved the port: [apps/backend/README.md](apps/backend/README.md) shows how to reserve 4000, 3000 and 11434 once.

**Checks:** `npm test` (all workspaces plus the offline audit), `npm run lint`, `npm run check:offline`. The live model evals are run by hand, with Ollama running: `npm run eval:rulebar -w apps/backend` (also `eval:supervisor`, `eval:caption`, `eval:meme`, `eval:reality`).

## Measured, not claimed

On Dishant's laptop (i5-12450HX, 16 GB, RTX 3050 6 GB), with the backend, dashboard, Chrome with the extension and Ollama all running, 19 Dec 2026:

| | Measured | Target |
|---|---|---|
| Rule Bar (Local LLM) | max 1.87 s | < 3 s |
| Chatbot Supervisor | max 1.72 s | < 3 s |
| Blur per image | avg 49–52 ms | < 100 ms |
| Policy sync, dashboard to extension | avg 27–57 ms | < 1 s |
| Peak RAM, whole stack | 3.2 GB | fits 16 GB |

Method and all runs: [docs/findings/03-speed-test-results.md](docs/findings/03-speed-test-results.md). A second laptop's full run (Lokesh, 21 Dec) is in [docs/findings/04-final-run-21-dec.md](docs/findings/04-final-run-21-dec.md). Numbers on screen are either measured live or marked "demo".

## How it holds up

- **Innovation:** blur before first paint, plain-English rules where code (not the model) builds the policy, an AI that supervises other AI chatbots, and tamper detection with a hash-chained audit log.
- **Feasibility:** everything above runs on a mid-range laptop, offline, against real Chrome and Windows policies. Tamper and resilience drills (backend hard-killed mid-write, Chrome restarted with the backend down, Ollama quit and restarted) are in [docs/plans/03-tamper-drills.md](docs/plans/03-tamper-drills.md).
- **Scalability:** no server cost per family, because it runs on hardware they already own. The same policy model extends to more than one child profile, and to a school fleet through the same Chrome and Windows policies.
- **Privacy:** the extension sends only the short text a check needs, to `127.0.0.1`. Alerts carry the category, never the content. The offline audit (`npm run check:offline`, part of `npm test`) fails if any bundled file points at the internet.

## Known limits

- **Windows and Chrome only.** Edge is blocked by policy while locked. Firefox and Brave are out of scope.
- **The child uses a Standard Windows account.** With admin rights, anyone can remove the policies.
- **The extension can be removed,** but removal is detected and the parent is alerted.
- **Someone who can run programs on the laptop can fool the backend and the extension.** Any local program can open the backend's socket and send fake heartbeats, which silences tamper detection. A program that takes port 4000 while the backend is down can also push a permissive policy to the extension; signing policies is planned. The extension can't hold a secret the child can't read.
- **The audit log is tamper-evident, not tamper-proof.** Editing a row breaks Verify Chain, but someone with write access to the database file can recompute every hash, or delete the newest entries.
- **Time-based rules trust the Windows clock.** Changing it needs admin, which the child's Standard account doesn't have.
- **The first blur after Chrome starts is slow** (about 19 s on Lokesh's laptop) while the on-device model loads. Images stay blurred until it's ready, so this fails closed.
- **The local model can be wrong.** Every AI check has a keyword or regex baseline next to it, and phrases the model quotes are kept only if they really appear in the text.
- **Prompt injection:** outside text is passed to the model inside data tags with an instruction not to follow it. That makes injection harder, not impossible; the keyword and regex checks don't depend on the model.

## Credits

| Component | Licence |
|---|---|
| [NSFWJS](https://github.com/infinitered/nsfwjs) (bundled MobileNetV2 model) | MIT |
| [TensorFlow.js](https://github.com/tensorflow/tfjs) | Apache-2.0 |
| [tesseract.js](https://github.com/naptha/tesseract.js), tesseract.js-core and the `eng` language data | Apache-2.0 |
| [exifr](https://github.com/MikeKovarik/exifr) | MIT |
| [Ollama](https://github.com/ollama/ollama) | MIT |
| [Qwen2.5-7B-Instruct](https://huggingface.co/Qwen/Qwen2.5-7B-Instruct) | Apache-2.0 |
| [Qwen2.5-3B-Instruct](https://huggingface.co/Qwen/Qwen2.5-3B-Instruct) (optional fallback) | Qwen Research License |
| [Fastify](https://fastify.dev) and its plugins, [Next.js](https://nextjs.org), [React](https://react.dev), [Tailwind CSS](https://tailwindcss.com), [zod](https://zod.dev), [esbuild](https://esbuild.github.io), [Vitest](https://vitest.dev) | MIT |
| [Plus Jakarta Sans](https://github.com/tokotype/PlusJakartaSans), served locally | SIL Open Font License 1.1 (`apps/dashboard/public/fonts/OFL.txt`) |
| Sandbox photos in `apps/sandbox/social-feed/img/` (`safe-*`, `swim-*`, `tricky-*`) | CC0 / public domain stock photos (StockSnap, rawpixel), re-encoded with metadata stripped |
| Meme images `meme-coded.png`, `meme-safe.png` | Drawn for this project |
| Safety Arcade characters, backdrops and badges (`apps/dashboard/components/arcade/art/`): original hand-built SVG | MIT (this project) |

The links above are for reading; nothing in the app loads from them.

## Licence

[MIT](LICENSE) © 2026 Lokesh Maheshwari and Dishant Pandey.
