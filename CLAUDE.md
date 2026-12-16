# ShieldArc — instructions for Claude Code

An on-device AI family safety shield for Windows + Chrome. Built by Lokesh and Dishant, started for AI Vibeathon 1.0. **The hackathon was cancelled (16 Dec 2026); the project continues with no deadline. Quality first: nothing is cut for time.**

## Read first
- The build plan, and the single source of truth for tasks: `docs/implementation/01-implementation-plan.md`. Read **Global Constraints**, **Team workflow**, **Shared interfaces**, then only your task's section.
- Why things are the way they are: `docs/decisions/` (D1–D41). Arcade: `docs/implementation/02-arcade-implementation-plan.md`.
- If the plan and the code disagree, stop and ask. Don't silently pick one.

## Architecture in one breath
Node 24 + TypeScript backend on `127.0.0.1:4000` (Fastify, `node:sqlite`, WebSocket `/ws`, owns every Ollama call) · Chrome MV3 extension (DNR blocking, Offscreen Document with WebSocket + NSFWJS + tesseract.js, content scripts) · Next.js 16 dashboard on `localhost:3000` · Red-Team sandbox pages at `*.localhost:4000` · `lock.ps1` / `unlock.ps1` for Chrome/Edge policies · Ollama at `127.0.0.1:11434` with `qwen2.5:7b` (fallback `qwen2.5:3b`), called only via `/v1/chat/completions` with `response_format` JSON schema.

## Who owns what (never edit the other lane's paths without asking)
| Lane | Person | Paths |
|---|---|---|
| A — Browser & OS | Lokesh | `apps/extension/**`, `apps/sandbox/**`, `scripts/windows/**`, `scripts/*.mjs` |
| B — Backend, AI & Web | Dishant | `apps/backend/**`, `apps/dashboard/**` |
| Shared contract | both | `packages/shared/**`, root `package.json`, `package-lock.json`, `tsconfig.base.json`, `.gitignore`, this file |

## Workflow rules
- One branch per task: `a/<task>-<slug>` or `b/<task>-<slug>`. Open a **draft PR** titled `[<task>] <name>` as soon as you start; that's how the other person sees what's taken.
- Before review: `git fetch && git rebase origin/main`, then `npm test` and `npm run lint` at the root. Squash-merge. Never push code straight to `main`.
- Contract changes (`packages/shared`) are **additive only**, in their own small `[contract]` PR, merged **before** the feature that needs them.
- Add dependencies only in your workspace: `npm i <pkg> -w apps/<name>`. Never hand-merge `package-lock.json`: take `origin/main`'s copy and re-run `npm install`.
- Stopping mid-task: push and write `Next step:` in the draft PR description, so anyone can continue.
- Tick the task's checkboxes in the plan in the same PR as the task.
- Commit messages: `feat:`, `fix:`, `test:`, `docs:`, `chore:`, with a scope (`feat(ext): …`, `feat(backend): …`).

## Testing (decision D32)
- Tests first **only for pure logic**: ledger chain, bedtime/date math, preset and patch validation, Rule Bar sanitizing, tamper rules, DNR rule building, blur decision, self-harm matching, lookalike scoring, PII regexes, backend API auth, and the < 1 s broadcast.
- Screens, extension DOM behaviour and PowerShell: run the task's manual smoke check and write the result in the PR.
- Never claim done without running the tests or the smoke check and showing the output.

## Hard rules (from decisions; breaking one breaks the pitch)
- **Offline always.** No CDN, remote font, remote image or remote model URL anywhere. Bundle tesseract's whole `tesseract.js-core` folder (6 `*.wasm.js` variants in v7) and `@tesseract.js-data/eng`. NSFWJS models come bundled. `npm run check:offline` must pass.
- **The extension never calls Ollama.** Only the backend does.
- **The backend never runs as admin** and never writes the registry. Never set `DeveloperToolsAvailability`.
- **Fail closed:** the extension enforces the cached policy when the backend is down; alerts queue.
- **Tamper alert** only if Chrome is running AND the heartbeat stopped AND no graceful-pause AND Dev Mode is off.
- **Self-harm:** never store or send the search words.
- **Wording:** "Zero content uploaded: no raw images, chats or browsing history ever leave the laptop." Labels say "On-Device AI" / "Local LLM" / "Meme Shield · OCR + Local LLM", never "VLM", "SLM" or a bare "0 bytes uploaded". Every number on screen is measured or marked "demo".
- **No secrets or `.env` in git.** Demo PIN comes from `SHIELDARC_PIN`.
- **Don't run `lock.ps1` on a dev machine** except for drills and rehearsal; unlock straight after.
- Arcade: Easy Mode only; `/arcade` is child-facing (no PIN); `enableArcade` stays `false` unless the arcade ships.

## Commands (once Task 1.1 lands)
- `npm ci` (use `npm install` only to add a dependency) · `npm run dev` (backend + dashboard + extension watch build) · `npm test` · `npm run lint` · `npm run check:offline`
- Dashboard: `http://localhost:3000` (not `127.0.0.1:3000`; the backend's CORS allows only that origin) · sandbox pages: `http://<name>.localhost:4000`
- Load the extension: `chrome://extensions` → Developer mode → Load unpacked → `apps/extension/dist`
- Ollama: started with `OLLAMA_KEEP_ALIVE=-1`; check with `curl http://127.0.0.1:11434/api/version`
- Windows scripts (admin prompt): `powershell -ExecutionPolicy Bypass -File scripts/windows/lock.ps1`

## Library facts already verified (2026-12-10) — don't re-guess
zod 4 → `z.toJSONSchema()` (strip its `$schema` key before sending to Ollama) · tesseract.js 7 → `createWorker('eng', 1, { workerPath, corePath: <folder>, langPath, workerBlobURL: false })`, word boxes via `recognize(img, {}, { blocks: true })` · NSFWJS 4 → `nsfwjs.load('MobileNetV2')` offline · extension CSP needs `'wasm-unsafe-eval'` · Tailwind 4 → tokens in `@theme` in `globals.css` · Chrome resolves `*.localhost` to loopback · **Rule Bar: the LLM returns an action list, code builds the patch (D42)**; working prompts for the Rule Bar and Supervisor are in `docs/plans/speedtest/llm-bench.mjs`, start from them. For anything else, check the docs (Context7) before writing the code.

## Brand
`#1A75FF` primary · `#163A7A` navy · `#96C2FF` sky · `#141619` ink · Plus Jakarta Sans (local `.woff2`) · mono for hashes, domains, ms. Designs: `ShieldArc media/*.png`.
