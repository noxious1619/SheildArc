# 01 — ShieldArc Implementation Plan

- **Date:** 2026-12-10
- **Author:** Lokesh (drafted with Claude)
- **Status:** Reviewed by Dishant (audit 2026-12-10); corrections applied per [decision 07](../decisions/07-plan-review-and-hardware.md). Re-planned 2026-12-12: team workflow, file ownership, sandbox moved to Lane A, arcade (decision 08) slotted into Phase 9. **16 Dec: the hackathon was cancelled; the project continues with no deadline** (see Timeline). Dates and "Round 1"/finale wording below are historical.

> **For agentic workers:** work one phase (or one 2–3-task slice) per fresh session or agent (D33). Give it this plan's Global Constraints, the Shared interfaces, its own phase section, and the current repo. Review the diff and run the phase's smoke check before merging. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the committed scope (Screens 1–8, decision D7) as one offline-capable product, working end to end and recorded. (Originally for the Round 1 submission on 17 Dec 2026 and the Delhi finale on 19 Dec; the hackathon was cancelled on 16 Dec, so there is no deadline. Quality comes first: nothing is cut for time.)

**Architecture:** One Node.js/TypeScript backend on `127.0.0.1:4000` owns SQLite, the WebSocket hub, the tamper monitor and every Ollama call. A Chrome MV3 extension does the enforcement: blocking rules, the pre-paint blur in an Offscreen Document, and content scripts. A Next.js dashboard on `localhost:3000` is the parent's Control Room. Two PowerShell scripts apply and remove the Windows Chrome/Edge policies. The Red-Team sandbox pages are served by the backend at `*.localhost:4000`.

**Tech stack (versions checked 2026-12-10, D35):** Node **24 LTS** on both laptops + TypeScript · Fastify 5 + `@fastify/websocket` 11 + `@fastify/static` 11 + `@fastify/cors` 11 · `node:sqlite` (verified on Node 24.18; `better-sqlite3` only if it fails on Dishant's laptop) · zod **4** (built-in `z.toJSONSchema`) · Vitest · Chrome MV3 + esbuild · NSFWJS 4 (models bundled in the package) + TensorFlow.js 4 · tesseract.js **7** + `@tesseract.js-data/eng` · exifr 7 · Next.js 16 (App Router) + Tailwind 4 · Ollama via `/v1/chat/completions` with `qwen2.5:7b` (fallback `qwen2.5:3b`; D46, confirmed on both laptops) · Windows PowerShell 5.1, scripts run with `powershell -ExecutionPolicy Bypass -File`.

**Spec:** this plan argues from the docs below, not from memory. Read them before starting a phase:
- [plans/01-product-overview.md](../plans/01-product-overview.md): screens, features, design status
- [findings/01-design-review.md](../findings/01-design-review.md): what each design shows; brand tokens
- [findings/02-hackathon-rules.md](../findings/02-hackathon-rules.md): rules, judging criteria
- [decisions/01](../decisions/01-kickoff-decisions.md) → [06](../decisions/06-submission-prep-and-llm-endpoint.md): D1–D29
- [plans/02-speed-test-checklist.md](../plans/02-speed-test-checklist.md): Phase 0
- Designs: `ShieldArc media/*.png`

---

## Global Constraints

Every task implicitly includes these.

- **Offline:** every runtime asset is local: model weights, the tesseract worker, **the whole `tesseract.js-core` folder** (v7 ships 6 `*.wasm.js` variants plus their `.wasm` files; copy all of them), `eng.traineddata.gz`, fonts (`.woff2`), and icons. No CDN URLs anywhere (D17, D23, D35).
- **Extension CSP:** the manifest sets `"content_security_policy": {"extension_pages": "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'"}`. tesseract (and the TF.js WASM backend, if used) need WebAssembly. tesseract runs with `workerBlobURL: false`.
- **Claim wording:** use exactly "Zero content uploaded: no raw images, chats or browsing history ever leave the laptop." Never write a bare "0 bytes uploaded" (D22).
- **AI labels:** "On-Device AI", "Meme Shield · OCR + Local LLM", "Local LLM". Never "VLM" or "SLM" (D16).
- **Every number shown in the UI is measured**, or visibly labelled "demo" (findings/01).
- **The extension never calls Ollama.** Only the backend does, via `POST {LLM_BASE_URL}/chat/completions` with `response_format: {type: "json_schema", json_schema: {name, schema}}`. `LLM_BASE_URL` defaults to `http://127.0.0.1:11434/v1` (D6, D29).
- **Ollama is started with `OLLAMA_KEEP_ALIVE=-1`.** The backend makes a warm-up call on startup and on Reset Demo (D24, D29).
- **The backend never runs as admin** and never writes the registry. It may *read* HKLM (D19).
- **Never set `DeveloperToolsAvailability`** (D23). Never claim removal is blocked in the local build (D12).
- **Edge:** `lock.ps1` sets the Edge `URLBlocklist = ["*"]`; `unlock.ps1` removes it (D20).
- **Fail-closed:** the extension enforces from the cached `PolicyConfig` in `chrome.storage.local` when the backend is down. Alerts queue and flush on reconnect (D21).
- **Tamper alert fires only if** `chrome.exe` is running **and** the heartbeat stopped **and** no graceful-pause **and** Dev Mode is off (D13, D19).
- **Judge Demo Mode** shrinks timers only. **Dev Mode** only pauses tamper alerts. **Reset Demo** restores the seed state in < 2 s.
- **`ENABLE_ARCADE = false`** hides "Play Mini-Game" (D8).
- **Senior preset** = lookalike strict ON, Reality Lens ON, anti-doxxing ON, blur OFF, Instagram timer OFF (D9).
- **Self-harm privacy:** the search query is never stored or sent. The parent alert omits the search words (design: Self-Harm screen).
- **Brand:** `#1A75FF` primary, `#163A7A` navy, `#96C2FF` sky, `#141619` ink; Plus Jakarta Sans (ExtraBold for headings); a mono font for hashes, domains and ms.
- **Repo hygiene:** no secrets or `.env` committed (D26). The demo PIN comes from `SHIELDARC_PIN` at first run.
- **Testing discipline (D32):** write tests first **only for pure logic** where a bug ruins the demo: ledger hash chain, bedtime and date math, preset/patch validation and merging, Rule Bar sanitizing, tamper rules, DNR rule building, blur decision, self-harm matching, lookalike scoring, PII regexes. Plus the backend API checks for auth and < 1 s broadcast. **Everything else** (React screens, extension DOM behaviour, PowerShell) gets a short manual smoke checklist in its task instead.
- **Rules:** credit every open-source library and model in the README (findings/02).

## Review Focus

These are the five failure modes most likely to bite on stage that no feature test covers by default. Each has a test in the task that owns the code.

1. **Backend killed mid-demo.** Blocks, timers, blur and the self-harm shield keep working; AI features show "Local AI Engine Offline"; alerts flush on restart. → Task 2.2 (`failClosed.test.ts`) and Task 7.1 (manual drill).
2. **Chrome restart, laptop sleep or SW eviction mid-demo.** No false "Extension Tampered" alert; timer usage isn't lost. → Task 1.5 (`tamperRules.test.ts`: chrome not running, gap < threshold) and Task 2.4 (`usage persists across SW restart`).
3. **Images the blur can't fetch** (data:, blob:, CORS-failing, < 64 px, lazy-loaded `srcset`). They must not stay blurred forever or be unblurred unchecked. → Task 4.1 (`unfetchable image → stays blurred with "Tap to review"`).
4. **LLM output that is valid JSON but wrong** (Rule Bar sets the wrong domain or unblocks everything). Never auto-apply: show a diff preview and require "Apply Live". → Task 6.2 (`rejects patch that removes all blocks without explicit wording`).
5. **Bedtime that crosses midnight, and day rollover for timer usage** (21:00–07:00; the date key changes at 00:00 local). → Task 1.1 (`isBedtime` table test) and Task 2.4 (`usage resets at local midnight`).

---

## Team workflow (read before every task)

Both of us build with Claude Code and the same [CLAUDE.md](../../CLAUDE.md). The rules below make sure we never edit the same files at the same time, and that either of us can pick up the other's task from where it stopped.

### Who owns which files

| Owner | Paths | Notes |
|---|---|---|
| **Lane A — Lokesh** (Browser & OS) | `apps/extension/**`, `apps/sandbox/**`, `scripts/windows/**`, `scripts/copy-vendor.mjs`, `scripts/check-offline.mjs` | Extension, Red-Team sandbox pages, Windows scripts |
| **Lane B — Dishant** (Backend, AI & Web) | `apps/backend/**`, `apps/dashboard/**` (including `app/arcade/**`) | Backend, LLM client, AI endpoints, dashboard, arcade |
| **Shared** (contract) | `packages/shared/**`, root `package.json`, `package-lock.json`, `tsconfig.base.json`, `.gitignore`, `CLAUDE.md` | Change only through a *contract PR* (below) |
| **Docs** | `docs/**` | Anyone. Each person ticks their own tasks' checkboxes in the same PR as the task |

The sandbox lives in its own folder (`apps/sandbox/`, Lane A) so the person writing a content script also writes the page it's tested on. The backend serves it unchanged (Task 1.6).

### Branches and merging
- `main` is always runnable. Never push straight to `main` except docs-only commits.
- One branch per task: `a/<task>-<slug>` or `b/<task>-<slug>`, e.g. `a/2.3-dnr-rules`, `b/1.6-routes-hub`. Short-lived: merged the same day.
- **Claim a task** by pushing its branch and opening a **draft PR** titled `[2.3] DNR rules`. The PR list is the live status board; there is no separate status file to conflict on.
- Before opening the PR for review: `git fetch && git rebase origin/main`, then `npm test` and `npm run lint` from the root. Merge with **squash**.
- A PR that touches only its owner's paths and passes tests may be self-merged. A PR that touches another lane's paths or `packages/shared` needs the other person's OK, or at least a ping.
- **Stacked PRs.** When a task needs an unmerged one, branch from it and set the PR base to that branch. After the lower PR is squash-merged, move the upper one: `git rebase --onto origin/main <old-base-branch> <branch>`, force-push, and retarget the PR to `main`.

### Contract changes (`packages/shared`)
- **Additive only:** new optional fields, new union members, new functions. Never rename or remove without both agreeing.
- A contract change goes in **its own small PR** (`[contract] add arcade message`), merged **before** the feature PR that uses it. Tell the other person; they rebase.
- If you need a contract change mid-task, open the contract PR, merge it, rebase your task branch onto it, and carry on.

### Lockfile and dependencies
- Add dependencies only inside your workspace: `npm i <pkg> -w apps/<name>`.
- **Never hand-merge `package-lock.json`.** On a conflict: `git checkout origin/main -- package-lock.json && npm install`, then commit. Then check `grep -c binding-win32-x64-msvc package-lock.json` is **3**: an incremental `npm install` can strip the Windows rolldown binding, and vitest then won't start.
- **Install with `npm ci`**, not `npm install`, unless you are adding a dependency.
- Root `package.json` scripts are written once in Task 1.1 and use `--workspaces`, so nobody needs to edit them later.

### Decision numbers
Pull before adding a decision. If two people pick the same number, whoever pushes second renumbers (this happened with 08; the speed-test decision is now **09**).

### Picking up the other person's task
- Every task in this plan lists its files, interfaces and tests, so anyone can start it cold.
- If you stop mid-task: push the branch and put **`Next step:`** plus anything surprising in the draft PR description.
- To take over: check out that branch, read the PR description, and continue. Tell the owner.
- Each lane can test its side alone: Lane A's unit tests mock `chrome.*`; Lane B's API tests use Fastify `inject` and a real `ws` client. The real end-to-end smoke checks start once Task 1.6 is on `main` (Sunday night).

## Timeline

**No deadline (16 Dec).** The hackathon was cancelled, so the day-by-day table, the cut list and the freeze are retired. Nothing is cut for time; quality first. Work in this order, one task (or one PR group) at a time:

| Order | Lane A — Lokesh | Lane B — Dishant |
|---|---|---|
| 1 | Review Lane B's open PRs; `check-offline` placeholder fix (7.2); extra heartbeat after a policy apply (2.1); this docs update | Fixes from review (#12 Rule Bar timers and guards, #20 Judge-mode gauge); merge the contract PRs, then the stack |
| 2 | End-to-end smoke of the extension against the real backend (redo the 2.3/2.4 smoke without the fake server) | 5.4, 5.5, 5.6 |
| 3 | 4.0 sandbox → 4.1 blur → 4.2 self-harm → 4.3 lookalike | 6.6 caption endpoint; 7.3 |
| 4 | 6.3 content script + NovaChat page → 6.6 content script + compose page → 2.6 popup | 6.4, 6.5 endpoints |
| 5 | 3.1 lock scripts → 3.2 drills → 7.1, 7.2 | 7.1 drills (backend side) |
| 6 | 6.4, 6.5 content; 7.4 demo script and rehearsal together; README and demo video | Arcade A1–A4 ([plan 02](02-arcade-implementation-plan.md)) if we still want it |

The original 12 Dec timeline and cut order are in git history (this file, before 16 Dec).

## Repository layout

```
package.json                  npm workspaces root; scripts: dev, test, lint, build
packages/shared/src/
  policy.ts                   PolicyConfig, presets, PolicyPatch, zod schemas
  messages.ts                 WebSocket message unions + zod
  alerts.ts                   Alert, Severity, AlertSource
  time.ts                     dateKey(), isBedtime(), minutesUntil()
  domains.ts                  normalizeDomain(), matchesDomain(), lookalikeScore()
  arcade.ts                   ArcadeProfile, GameResultPayload, … (plan 02, Lane B adds it)
apps/backend/src/
  server.ts                   Fastify bootstrap, binds 127.0.0.1:4000
  db.ts                       node:sqlite open + migrations
  seed.ts                     seed state for first run and Reset Demo
  policyStore.ts              get/put/applyPreset/applyPatch, version bump
  ledger.ts                   hash-chained append/verify/export
  alertsStore.ts
  auth.ts                     PIN hash, attempts, session tokens
  permissions.ts              Ask-Permission requests
  hub.ts                      WebSocket hub: clients, broadcast, heartbeats
  tamper.ts                   tamper rules + chrome/registry probes
  system.ts                   graceful-pause, dev mode, judge mode, reset demo
  egress.ts                   counter of non-localhost requests (X-Ray HUD)
  llm/client.ts               OpenAI-style chat call with a JSON schema
  llm/prompts.ts              system prompts per feature
  ai/ruleBar.ts  ai/supervisor.ts  ai/realityLens.ts  ai/meme.ts  ai/caption.ts
  routes/*.ts                 REST routes grouped by area (arcade routes per plan 02)
apps/sandbox/                 Lane A: static Red-Team pages, one folder per *.localhost host
  redteam/  social-feed/  companion-ai/  shop/  search/  CREDITS.md
apps/extension/
  manifest.json               MV3; fixed "key" so the extension ID is stable
  build.mjs                   esbuild bundles → dist/
  src/sw/                     service worker: policy cache, DNR rules, timers, alarms
  src/offscreen/              WebSocket, heartbeat, NSFWJS, tesseract
  src/content/                blur.ts, timerOverlay.ts, shorts.ts, selfHarm.ts,
                              lookalike.ts, supervisor.ts, realityLens.ts, doxxing.ts,
                              pinModal.ts (shadow-DOM in-page PIN)
  src/pages/                  blocked.html, breathing.html, popup.html
  vendor/                     tesseract worker/core/lang (git-ignored, copied from node_modules by script)
apps/dashboard/               Next.js app (App Router)
  app/unlock  app/(control)/page.tsx  app/alerts  app/sites
  app/arcade/                 Safety Arcade (plan 02), NOT behind the parent PIN
  lib/api.ts  lib/ws.ts  lib/tokens.css
scripts/windows/
  lock.ps1  unlock.ps1  verify.ps1
scripts/
  copy-vendor.mjs             copies tesseract assets from node_modules into the extension
  check-offline.mjs           fails if any built file references a non-localhost URL
```

## Shared interfaces (defined in Phase 1, used everywhere)

These names are binding. Later tasks reference them instead of repeating them.

```ts
// packages/shared/src/policy.ts
export type PresetId = 'kid' | 'teen' | 'focus' | 'senior';
export type Sensitivity = 'strict' | 'balanced';
export type GuardId = 'imageShield' | 'selfHarmShield' | 'lookalikeShield'
                    | 'chatbotSupervisor' | 'realityLens' | 'antiDoxxing';   // "6/6 guards" = these six
export interface Schedule { start: string /* "HH:MM" */; end: string; days: number[] /* 0=Sun */ }
export interface BlockedDomain { domain: string; category: 'social'|'chat'|'streaming'|'custom'; enabled: boolean;
  schedule?: Schedule }              // D43: blocked only inside this window ("after 9 PM"); absent = always
export interface SiteTimer { domain: string; dailyLimitMin: number; days?: number[] }   // D43: absent = every day
export interface Bedtime { enabled: boolean; start: string /* "HH:MM" */; end: string; days: number[] /* 0=Sun */ }
export interface Grant { domain: string; extraMin: number; dateKey: string; expiresAt: string } // expiresAt: UTC ISO, now + grantSeconds(extraMin, judge); lifts a block until then (timers get extraMin instead)
export interface PolicyConfig {
  version: number; updatedAt: string; preset: PresetId;
  guards: Record<GuardId, boolean>;
  sensitivity: Sensitivity;          // blur thresholds
  lookalikeStrict: boolean;
  shortsHider: boolean;
  blockedDomains: BlockedDomain[];   // "Block Instagram Entirely" = instagram.com entry enabled
  timers: SiteTimer[];
  bedtime: Bedtime;
  grants: Grant[];
  enableArcade: boolean;            // default false (D8); true only when the arcade ships
}
export type PolicyPatch = Partial<Omit<PolicyConfig, 'version'|'updatedAt'>>;
export const PRESETS: Record<PresetId, Omit<PolicyConfig,'version'|'updatedAt'>>;
export const policyConfigSchema: z.ZodType<PolicyConfig>;
export const policyPatchSchema: z.ZodType<PolicyPatch>;

// packages/shared/src/ruleActions.ts — D42: the Rule Bar LLM returns actions; code builds the patch
export type RuleAction =
  | { action: 'block_site' | 'unblock_site'; site: string }
  | { action: 'time_limit'; site: string; minutes: number; days?: number[] }
  | { action: 'block_during'; site: string; start: string; end: string; days?: number[] }
  | { action: 'guard_on' | 'guard_off'; guard: GuardId }
  | { action: 'set_blur_strict' | 'set_blur_balanced' | 'hide_shorts' | 'show_shorts' }
  | { action: 'set_bedtime'; start: string; end: string; days?: number[] }
  | { action: 'unsupported'; note: string };
export const ruleActionsJsonSchema: object;   // flat object schema (all fields optional + action enum), as tested in Phase 0
export const KNOWN_SITES: Record<string, string>;   // alias → domain: instagram→instagram.com, yt/youtube→youtube.com, …
export function actionsToPatch(current: PolicyConfig, actions: RuleAction[], text: string):
  { patch: PolicyPatch; summary: string[]; unsupported: string[]; warnings: string[] };

// packages/shared/src/alerts.ts
export type Severity = 'critical' | 'high' | 'medium' | 'info';
export type AlertSource = 'blur'|'meme'|'selfharm'|'lookalike'|'supervisor'|'realitylens'
                        |'doxxing'|'tamper'|'policy'|'permission'|'pin'|'system';
export interface AlertInput { severity: Severity; source: AlertSource; title: string; detail: string; site?: string }
export interface Alert extends AlertInput { id: string; at: string }

// packages/shared/src/messages.ts — every message is zod-validated on receipt
export type ClientMsg =
  | { type: 'hello'; client: 'extension' | 'dashboard'; policyVersion: number }
  | { type: 'heartbeat'; at: string; policyVersion: number; dnrRuleCount: number }
  | { type: 'alert'; alert: AlertInput; queuedAt?: string }
  | { type: 'usage'; domain: string; dateKey: string; seconds: number }   // today's running total, not a delta (upsert)
  | { type: 'askPermission'; domain: string; reason: PermissionReason; note?: string };
export type ServerMsg =
  | { type: 'policy'; policy: PolicyConfig }
  | { type: 'alert'; alert: Alert }
  | { type: 'permissionRequest'; request: PermissionRequest }
  | { type: 'permissionDecision'; id: string; approved: boolean; extraMin: number; domain: string }
  | { type: 'system'; state: SystemState }
  | { type: 'arcade'; profile: ArcadeProfile }               // added by plan 02 (arcade); replaces its 'ARCADE_UPDATED'
  | { type: 'demoReset'; at: string };                       // extension clears local usage + alert queue
export type PermissionReason = 'homework' | 'ten_mins' | 'finish_message' | 'arcade';
export interface PermissionRequest { id: string; at: string; domain: string; reason: PermissionReason; note?: string; status: 'pending'|'approved'|'denied' }
export interface SystemState { judgeDemoMode: boolean; devMode: boolean; gracefulPauseUntil: string | null;
  extensionOnline: boolean; aiEngineOnline: boolean; policyLocked: boolean; egressCount: number }
```

**Preset values** (D4, D9 fixed; Teen and Focus approved in decision 07. `blockedDomains` is domain-level only, so Shorts are handled by `shortsHider`, never by a `youtube.com/...` path):

| | Kid | Teen | Focus | Senior |
|---|---|---|---|---|
| imageShield | ON, strict | ON, balanced | ON, balanced | **OFF** |
| selfHarmShield | ON | ON | ON | ON |
| lookalikeShield | ON | ON | ON | ON, **strict** |
| chatbotSupervisor | ON | ON | OFF | OFF |
| realityLens | OFF | ON | OFF | **ON** |
| antiDoxxing | ON | ON | OFF | **ON** |
| Instagram | **30 min timer** | 60 min timer | blocked | **no timer** |
| Blocked | tiktok.com, discord.com | — | instagram.com, netflix.com | — |
| Shorts hider | ON | ON | ON | OFF |
| Bedtime | 21:00–07:00 daily | 23:00–06:00 Sun–Thu | off | off |

**Cut features and presets:** if a feature is cut (see the cut order), its guard is removed from every preset and its toggle hidden. No preset may show a toggle for something that isn't built. Cutting Reality Lens means Senior loses that guard; say so in the pitch.

**Ports and hosts:** backend `127.0.0.1:4000` (REST `/api/*`, WebSocket `/ws`); dashboard `localhost:3000`; Ollama `127.0.0.1:11434`. Sandbox hosts: `redteam.localhost:4000`, `social-feed.localhost:4000`, `companion-ai.localhost:4000`, `shop.localhost:4000`, `search.localhost:4000`. Chrome resolves `*.localhost` to loopback without a hosts-file edit (verified on Chrome 158 on 2026-12-10: `social-feed.localhost:4999` reached a local server). The designs show `*.local`; the labels get updated to `*.localhost`.

**Judge Demo Mode timings:** Instagram limit 30 min → 30 s; Ask-Permission grant 10 min → 20 s; tamper threshold 35 s → 20 s. Everything else is unchanged.

---

## Phase 0 — Speed test (gate, 12 Dec, ~1.5 h, both laptops in parallel)

**Status 12 Dec:** Lokesh's laptop done for the LLM and plain-page blur ([findings/03](../findings/03-speed-test-results.md), [decision 09](../decisions/09-speed-test-and-rule-bar-design.md)). Dishant's laptop done for the LLM: 7b at 1.0–1.9 s, so D46 is confirmed (qwen2.5:7b on both). Sections 3–5 still open (see findings/03).

**Goal:** confirm the numbers every later phase depends on, on **both** laptops (D34): Lokesh's (Core Ultra 9 275HX, 64 GB, RTX 5070 Ti 12 GB) is the **primary demo laptop**; Dishant's (i5-12450HX, 16 GB, RTX 3050 6 GB) is the **backup demo laptop** and the "typical family laptop" reference.

### Task 0.1: Run the checklist and record the results

**Files:**
- Create: `docs/findings/03-speed-test-results.md`
- Modify: `docs/decisions/README.md` (log the model choice and any fallback that triggered)

- [ ] **Step 1:** Each person does sections 0–4 and 2b of [plans/02-speed-test-checklist.md](../plans/02-speed-test-checklist.md) on their own laptop. Section 5 (Windows policies) runs only on the primary demo laptop, and is undone at the end. Throwaway scripts go in `C:\temp\shieldarc-speedtest`, not the repo.
- [x] **Step 2:** Copy the filled tables into `findings/03-speed-test-results.md`. Add one line per section: PASS, or FAIL plus the exact error text.
- [x] **Step 3:** Decide, and record as **decision 09**:
  - The text model: the **largest** candidate that meets the targets on **both** laptops, so the backup laptop can run the same demo.
  - Ollama or llama-server (D29 rule: ≥ 30 % faster).
  - Where OCR runs: in the offscreen document by default, or in the backend if the MV3 worker or CSP fails (Dishant's note).
  - Whether NSFWJS runs in offscreen (default) or ONNX Runtime Web is needed (D17).
  - Measured policy-apply latency: how long Chrome takes to pick up registry changes.
- [x] **Step 4:** Commit: `docs: record speed test results and decision 09`.

**20 Dec:** Steps 2–4 are done ([findings/03](../findings/03-speed-test-results.md), [decision 09](../decisions/09-speed-test-and-rule-bar-design.md)). Step 1 stays open for what is still unmeasured: OCR offline on the meme and the badge photo (section 3), and the Windows policies as admin (section 5, covered by Task 3.1). Peak RAM (section 4) was measured in Task 7.3.

**Gate:** if peak RAM on Dishant's 16 GB laptop is > 13.5 GB with everything running, pick a smaller model. If NSFWJS fails in offscreen *and* in ONNX Runtime Web, the blur moves to the backend (D1 fallback). Raise it before continuing.

---

## Phase 1 — Monorepo, shared types, backend core (12–14 Dec, Lane B; Task 1.1 together)

**Goal:** a tested backend that stores the policy, broadcasts it in < 1 s, logs alerts to a hash-chained ledger, gates changes behind the PIN, detects tamper, serves the sandbox, and talks to the local LLM (Task 1.7). Lane B owns it; Task 1.1 is done together.

### Task 1.1: Workspace scaffold and shared package

**Files:**
- Create: `package.json`, `tsconfig.base.json`, `.gitignore` (add `node_modules`, `dist`, `.next`, `*.db`, `apps/extension/vendor/`, `.env*`), `.editorconfig`
- Create: `packages/shared/{package.json,tsconfig.json,src/index.ts,src/policy.ts,src/alerts.ts,src/messages.ts,src/time.ts,src/domains.ts}`
- Test: `packages/shared/test/{policy,time,domains}.test.ts`

**Interfaces:** produces everything in "Shared interfaces" above, plus:
- `dateKey(d: Date): string`: local date `YYYY-MM-DD`
- `isBedtime(b: Bedtime | Schedule, now: Date): boolean` (also used for a site's `schedule`; a `Bedtime` with `enabled: false` is never active)
- `normalizeDomain(input: string): string`: lowercase, strips the scheme, `www.`, path and port
- `matchesDomain(host: string, domain: string): boolean`: exact or subdomain
- `lookalikeScore(host: string, brands: string[]): { brand: string; score: number } | null`: **added in Task 4.3** (with its tests, via a contract PR), not in 1.1
- ~~`policyPatchJsonSchema`~~ removed in review: the Rule Bar sends `ruleActionsJsonSchema` instead (D42)
- `domainSchema`, `dateKeySchema`: every `domain` field in policy **and** messages is normalized (`www.instagram.com` → `instagram.com`) so usage and timers match (review fix)
- `clonePreset(id)`: `PRESETS` is deep-frozen; apply a preset with `clonePreset` (review fix)
- Self-harm alerts accept only the fixed texts `SELF_HARM_ALERT_*` / `CHECK_IN_ALERT_*` (schema-enforced, review fix). A schedule with `start === end` means the whole listed day

- [x] **Step 1: Write the failing tests**

```ts
// time.test.ts
const b = { enabled: true, start: '21:00', end: '07:00', days: [0,1,2,3,4,5,6] };
test.each([
  ['20:59', false], ['21:00', true], ['23:59', true], ['00:00', true], ['06:59', true], ['07:00', false],
])('isBedtime crosses midnight at %s → %s', (hm, want) => {
  const [h, m] = hm.split(':').map(Number);
  expect(isBedtime(b, new Date(2026, 11, 14, h, m))).toBe(want);
});
test('bedtime respects days: Mon-only rule is off on Tue 22:00', () => {
  expect(isBedtime({ ...b, days: [1] }, new Date(2026, 11, 15, 22, 0))).toBe(false);
});
// A Mon 21:00–07:00 rule still applies at Tue 06:00 (the window started on Monday)
test('overnight window belongs to its start day', () => {
  expect(isBedtime({ ...b, days: [1] }, new Date(2026, 11, 15, 6, 0))).toBe(true);
});
test('dateKey uses local time', () => expect(dateKey(new Date(2026, 11, 17, 0, 5))).toBe('2026-12-17'));

// domains.test.ts
expect(normalizeDomain('https://WWW.Instagram.com/reels/x')).toBe('instagram.com');
expect(matchesDomain('m.instagram.com', 'instagram.com')).toBe(true);
expect(matchesDomain('notinstagram.com', 'instagram.com')).toBe(false);

// policy.test.ts
test('every preset passes the schema', () => {
  for (const p of Object.values(PRESETS)) expect(policyConfigSchema.safeParse({ ...p, version: 1, updatedAt: 'x' }).success).toBe(true);
});
test('senior preset matches D9', () => {
  const s = PRESETS.senior;
  expect([s.lookalikeStrict, s.guards.realityLens, s.guards.antiDoxxing, s.guards.imageShield]).toEqual([true, true, true, false]);
  expect(s.timers.find(t => t.domain === 'instagram.com')).toBeUndefined();
});
test('kid preset has instagram 30m timer and it is not hard-blocked (D4)', () => {
  expect(PRESETS.kid.timers).toContainEqual({ domain: 'instagram.com', dailyLimitMin: 30 });
  expect(PRESETS.kid.blockedDomains.find(d => d.domain === 'instagram.com')?.enabled ?? false).toBe(false);
});
test('presets are deep-frozen; clonePreset is independent', ...);
test('schedule and timer days are optional (D43)', () => {
  expect(policyConfigSchema.safeParse({ ...PRESETS.kid, version: 1, updatedAt: 'x',
    timers: [{ domain: 'instagram.com', dailyLimitMin: 45, days: [0, 6] }],
    blockedDomains: [{ domain: 'instagram.com', category: 'social', enabled: true, schedule: { start: '21:00', end: '06:00', days: [0,1,2,3,4,5,6] } }] }).success).toBe(true);
});
```

- [x] **Step 2:** Run `npm test -w packages/shared`. Expected: FAIL (modules missing).
- [x] **Step 3:** Implement. zod 4 schemas; JSON Schema via the built-in `z.toJSONSchema` (strip `$schema`). Root `"test"` runs every workspace, then `check-offline.mjs`.
- [x] **Step 4:** Run `npm test -w packages/shared`. Expected: PASS.
- [x] **Step 5:** Commit: `chore: scaffold workspaces and shared policy types`.

### Task 1.2: Database, seed, policy store

**Files:**
- Create: `apps/backend/{package.json,tsconfig.json}`, `src/db.ts`, `src/seed.ts`, `src/policyStore.ts`
- Test: `apps/backend/test/policyStore.test.ts`

**Interfaces:**
- Consumes: `PolicyConfig`, `PRESETS`, `policyConfigSchema`, `PolicyPatch` (1.1)
- Produces:
  - `openDb(path: string): DatabaseSync`. Tables: `kv(key TEXT PK, value TEXT)`, `alerts`, `ledger`, `permissions`, `usage(domain, date_key, seconds, PK(domain,date_key))`, `pin(hash, salt, failed, locked_until)`.
  - `seed(db, opts: { pin: string }): void`: Kid preset, version 1, empty alerts/usage, first ledger entry "System initialised".
  - `getPolicy(db): PolicyConfig`
  - `applyPreset(db, id: PresetId): PolicyConfig`
  - `applyPatch(db, patch: PolicyPatch): PolicyConfig`. Validates the merged result; bumps `version`; sets `updatedAt`.
  - `addGrant(db, g: Grant): PolicyConfig`

- [x] **Step 1: Write failing tests:** use an in-memory db (`':memory:'`). 13 tests, including the five listed plus: seed leaves alerts/usage/permissions empty and writes the genesis ledger row; `isSeeded`; the PIN is stored as a salted scrypt hash; `applyPreset` can't mutate the frozen `PRESETS`; `applyPatch` normalizes domains; `applyPatch` can't switch the arcade on; versions only ever rise.
  - `seed → getPolicy().preset === 'kid' && version === 1`
  - `applyPreset('senior') → version 2, guards.imageShield === false`
  - `applyPatch({ shortsHider: false }) keeps every other field unchanged`
  - `applyPatch with an invalid domain ('not a domain') throws ZodError and leaves version unchanged`
  - `addGrant pushes a grant and bumps version`
- [x] **Step 2:** Run `npm test -w apps/backend`. Expected: FAIL. (Got: FAIL, modules missing.)
- [x] **Step 3:** Implement with `node:sqlite` `DatabaseSync`. Store the policy as JSON in `kv['policy']`. Each mutation runs in a transaction (`tx()` in `db.ts`, `BEGIN IMMEDIATE`).
- [x] **Step 4:** Run the tests. Expected: PASS. (13/13 on 12 Dec; shared still 33/33, lint clean.)
- [x] **Step 5:** Commit: `feat(backend): sqlite store, seed and policy mutations`.

**Added beyond the listed files,** because `seed` needs them and Tasks 1.3/1.4 would otherwise duplicate the logic: `src/canonical.ts` (`canonicalJson`, `GENESIS_PREV_HASH`, `ledgerHash` using Task 1.3's exact formula, so the genesis row is already chain-valid) and `src/pin.ts` (`hashPin`/`verifyPin`, scrypt + 16-byte salt, Task 1.4's scheme). Task 1.3's `appendLedger` and 1.4's `auth.ts` import these rather than re-implementing them. `writePolicy` and `isSeeded` are also exported (1.5's `resetDemo` and 1.6's startup seed need them).

**Note on `enableArcade`:** the plan's `PolicyPatch` omits it, but the merged contract's `policyPatchSchema` includes it. `applyPatch` drops the field, so no patch or Rule Bar sentence can switch the arcade on (D8). Flagged to Lane A as a contract question.

### Task 1.3: Hash-chained ledger and alerts

**Files:** Create `src/ledger.ts`, `src/alertsStore.ts`. Test: `test/ledger.test.ts`, `test/alerts.test.ts`

**Interfaces:**
- `appendLedger(db, entry: { kind: string; summary: string; data?: unknown }): LedgerEntry`, where `LedgerEntry = { seq, at, kind, summary, data, prevHash, hash }` and `hash = sha256(prevHash + '|' + seq + '|' + at + '|' + kind + '|' + summary + '|' + canonicalJson(data))`. The genesis `prevHash` is 64 zeros.
- `verifyLedger(db): { ok: true; count: number } | { ok: false; brokenAt: number }`
- `exportLedger(db): LedgerEntry[]`
- `addAlert(db, a: AlertInput): Alert`. Validates with `alertInputSchema`, which only allows the fixed `SELF_HARM_ALERT_*` / `CHECK_IN_ALERT_*` texts for `source: 'selfharm'`, so a buggy caller can't leak the query. Apply presets with `clonePreset` (never mutate `PRESETS`). Severity `critical` or `high` also appends a ledger entry. Every `tamper`, `pin`, `policy` and `system` alert is ledgered regardless of severity.
- `listAlerts(db, f: { severity?: Severity; source?: AlertSource; q?: string; limit?: number }): Alert[]`, newest first.

- [x] **Step 1: Write failing tests**

```ts
test('chain verifies after 3 appends', () => { /* append ×3 */ expect(verifyLedger(db)).toEqual({ ok: true, count: 4 }); }); // +genesis
test('editing a row breaks the chain at that seq', () => {
  db.prepare("UPDATE ledger SET summary='edited' WHERE seq=2").run();
  expect(verifyLedger(db)).toEqual({ ok: false, brokenAt: 2 });
});
test('selfharm alert with free text is rejected by the shared schema', () => {
  expect(() => addAlert(db, { severity: 'critical', source: 'selfharm', title: 'Crisis support shown', detail: 'how to ...' })).toThrow();
});
test('listAlerts filters by severity and text', ...);
```

- [x] **Step 2–4:** Run → FAIL → implement (`node:crypto` `createHash('sha256')`; canonical JSON = keys sorted recursively) → PASS. **23 tests** (backend 42/42 in total), including the four listed plus: each entry links to the one before it; editing the `data` column breaks the chain; deleting an entry breaks it at the gap; **rewriting a row *and* its own hash still breaks it at the next entry** (the strongest attack available to someone holding the db file); `data` round-trips through canonical JSON; a ledgered self-harm alert carries no search words; `listAlerts` treats LIKE wildcards as literal text.
- [x] **Step 5:** Commit: `feat(backend): hash-chained ledger and alert store`.

**`tx()` is now re-entrant** (`db.ts`): `addAlert` calls `appendLedger`, and SQLite has no nested `BEGIN`. The outermost call owns the transaction; inner calls use a `SAVEPOINT`, so an inner failure rolls back only its own writes. Task 1.4's `decide` → `addGrant` and 1.5's `resetDemo` need the same. Covered by `test/db.test.ts` (6 tests).

**`verifyLedger` reports `brokenAt`** as the first entry that doesn't add up. For a row whose own hash was forged too, that is the entry *after* it, because its `prevHash` still points at the original — which is the point of the chain.

**Alerts are ledgered** when severity is `critical`/`high`, or when the source is `tamper`/`pin`/`policy`/`system`, as one entry either way. The alert row and its ledger entry are written in one transaction, so the audit log can never disagree with the feed.

### Task 1.4: PIN auth and permissions

**Files:** Create `src/auth.ts`, `src/permissions.ts`. Test: `test/auth.test.ts`, `test/permissions.test.ts`

**Interfaces:**
- `setPin(db, pin: string)`: `scrypt`, random 16-byte salt. The PIN must be 4 digits.
- `checkPin(db, pin, now): { ok: true; token: string; expiresAt: string } | { ok: false; attemptsLeft: number } | { ok: false; lockedUntil: string }`. 3 attempts, then a 60 s lock. Each failure adds alert `pin`/`high` "Failed PIN attempt". The token is 32 random bytes in hex, valid 15 min, kept in memory.
- `requireToken(token?: string): boolean`
- `createRequest(db, r): PermissionRequest`, `decide(db, id, approved, extraMin): PermissionRequest`. On approval it calls `addGrant` for today's `dateKey` with `expiresAt = now + grantSeconds(extraMin, judgeDemoMode)` (shared helper; Judge Mode 10 min → 20 s). Deciding an already-decided request throws.

- [x] **Step 1: Failing tests:**
  - `correct PIN → token`
  - `3 wrong → 4th returns lockedUntil even if correct`
  - `lock expires after 60 s (inject now)`
  - `failed attempt writes a pin alert`
  - `approve adds grant {domain, extraMin:10, dateKey: today, expiresAt: now + 600 s}` (Judge Mode: + 20 s)
  - `deciding twice throws`
- [x] **Steps 2–4:** FAIL → implement → PASS.
- [x] **Step 5:** Commit: `feat(backend): PIN gate with lockout and ask-permission store`.

**Done 13 Dec:** 19 tests (backend 61/61, shared 34/34, lint clean). Additions to the interfaces above:
- `listRequests(db, status?)`, newest first, for Task 1.6's `GET /api/permissions?status=pending`.
- `decide(db, id, approved, extraMin, { now?, judgeDemoMode? })`: **1.6 must pass `getState().judgeDemoMode`**. Status update and grant are one transaction, so an invalid `extraMin` leaves the request pending.
- `clearTokens()` for tests (the demo reset keeps tokens). `checkPin` and `requireToken` take an optional `now`.
- While locked, the PIN isn't checked and no alert is added.

### Task 1.5: Tamper rules and system state

**Files:** Create `src/tamper.ts`, `src/system.ts`, `src/egress.ts`. Test: `test/tamperRules.test.ts`, `test/system.test.ts`

**Interfaces:**
- `shouldFireTamper(i: { chromeRunning: boolean; lastHeartbeatAt: number | null; now: number; thresholdMs: number; gracefulPauseUntil: number | null; devMode: boolean; alreadyFired: boolean }): boolean`. A pure function.
- `isChromeRunning(): Promise<boolean>`: `tasklist /FI "IMAGENAME eq chrome.exe" /NH` via `execFile`.
- `readChromePolicies(): Promise<{ incognito: number|null; guest: number|null; safeSearch: number|null; blocklistHasExtensions: boolean; edgeBlocked: boolean }>`: `reg query` on `HKLM\SOFTWARE\Policies\Google\Chrome` (plus `\URLBlocklist`) and `HKLM\SOFTWARE\Policies\Microsoft\Edge\URLBlocklist`. Reading needs no admin.
- `startTamperMonitor(deps): () => void`: every 5 s it evaluates the extension heartbeat; every 15 s it reads policies.
  - `policyLocked` = every expected value is present.
  - If the policies go from locked to missing with no graceful-pause, it fires alert `tamper`/`critical` "Browser policy removed".
- `system.ts`:
  - `getState()`
  - `setGracefulPause(minutes)`
  - `setDevMode(on)`
  - `setJudgeDemo(on)`
  - `resetDemo(db): Promise<{ ms: number }>`: re-seeds the policy, alerts, usage and permissions; appends a ledger entry "Demo reset"; keeps the ledger history; keeps the PIN; calls the injected `warmUp()` from Task 1.7 (a no-op until 1.7 lands). **Policy versions stay increasing across a reset** (new version = old + 1, not 1). The route broadcasts `{type:'demoReset'}` and then the new `policy`.
- `egress.ts`: `countEgress(url: string)`, `getEgressCount()`. Installed as a wrapper around the backend's global `fetch`; counts only hosts that aren't `127.0.0.1`, `localhost` or `::1`.

- [x] **Step 1: Failing tests**

```ts
const base = { chromeRunning: true, lastHeartbeatAt: 0, now: 40_000, thresholdMs: 35_000, gracefulPauseUntil: null, devMode: false, alreadyFired: false };
test('fires when chrome runs, heartbeat stale, no pause', () => expect(shouldFireTamper(base)).toBe(true));
test('silent when chrome is closed', () => expect(shouldFireTamper({ ...base, chromeRunning: false })).toBe(false));
test('silent within threshold (sleep/restart blip)', () => expect(shouldFireTamper({ ...base, now: 30_000 })).toBe(false));
test('silent during graceful pause', () => expect(shouldFireTamper({ ...base, gracefulPauseUntil: 60_000 })).toBe(false));
test('silent in dev mode', () => expect(shouldFireTamper({ ...base, devMode: true })).toBe(false));
test('fires once, not every tick', () => expect(shouldFireTamper({ ...base, alreadyFired: true })).toBe(false));
test('never-seen extension does not fire before first hello', () => expect(shouldFireTamper({ ...base, lastHeartbeatAt: null })).toBe(false));
// system.test.ts
test('resetDemo restores kid preset, clears alerts, keeps ledger valid, < 2000 ms', async () => { ... expect(ms).toBeLessThan(2000); expect(verifyLedger(db).ok).toBe(true); });
test('egress ignores localhost', () => { countEgress('http://127.0.0.1:11434/v1'); expect(getEgressCount()).toBe(0); countEgress('https://example.com'); expect(getEgressCount()).toBe(1); });
```

- [x] **Steps 2–4:** FAIL → implement → PASS. `alreadyFired` resets when a heartbeat arrives again, which also adds the alert `tamper`/`info` "Extension back online".
- [x] **Step 5:** Commit: `feat(backend): tamper rules, policy probe, system modes, egress counter`.

**Done 13 Dec:** 36 tests (backend 97/97, shared 34/34, lint clean). Read-only probe on a dev machine with Chrome open: `isChromeRunning: true`, all policies null/false. Additions and choices:
- Alert title for a stale heartbeat: **"Extension Tampered"** (D13). Threshold 35 s, **20 s in Judge Demo Mode**.
- **One threshold of grace** after Chrome reopens or the laptop wakes (Review Focus #2).
- A failed `reg query` (other than "key not found") keeps the last known `policyLocked`.
- `system.ts`: call `initSystem(db)` once at startup. `devMode`, `judgeDemoMode` and `gracefulPauseUntil` persist in `kv`. `getMonitorInput()` feeds the monitor's `getSystem`; `setAiEngineOnline` is for 1.7.
- `resetDemo` keeps the ledger, PIN, tokens and modes, and doesn't fail if the warm-up does.
- Egress counting treats `*.localhost` as local.

### Task 1.6: HTTP routes and WebSocket hub

**Files:** Create `src/server.ts`, `src/hub.ts`, `src/routes/{policy,auth,alerts,ledger,permissions,system}.ts`. Test: `test/api.test.ts` (Fastify `inject`), `test/hub.test.ts` (a real `ws` client)

**Interfaces (REST).** 🔒 = needs `Authorization: Bearer <PIN token>`.

| Method | Path | Body → Response |
|---|---|---|
| GET | `/api/policy` | → `PolicyConfig` |
| POST 🔒 | `/api/policy/preset` | `{preset}` → `PolicyConfig` |
| PATCH 🔒 | `/api/policy` | `PolicyPatch` → `PolicyConfig` |
| POST | `/api/auth/pin` | `{pin}` → 200 `{token, expiresAt}` / 401 `{attemptsLeft}` / 429 `{lockedUntil}` |
| GET | `/api/alerts` | `?severity&source&q&limit` → `Alert[]` |
| GET | `/api/ledger` · `/api/ledger/verify` · `/api/ledger/export` | → entries / verify result / a JSON file download |
| GET | `/api/permissions?status=pending` | → `PermissionRequest[]` |
| POST | `/api/permissions` | `{domain, reason, note?}` → `PermissionRequest` (same as the WS `askPermission`; used by the arcade's +10 min button) |
| POST 🔒 | `/api/permissions/:id/decision` | `{approved, extraMin}` → `PermissionRequest` |
| GET | `/api/system/state` | → `SystemState` |
| POST 🔒 | `/api/system/graceful-pause` | `{minutes, reason}` → `SystemState` |
| POST 🔒 | `/api/system/dev-mode` · `/judge-demo` | `{enabled}` → `SystemState` |
| POST 🔒 | `/api/system/reset-demo` | → `{ms}` |
| GET | `/api/usage?dateKey=` | → `{domain, seconds}[]` |

- Graceful-pause is protected by the Parent PIN like every other change (D31). `unlock.ps1` asks for the PIN.
- **WebSocket `/ws`:** on `hello`, send `policy` and `system` immediately. Every policy mutation broadcasts `policy` to all clients. `heartbeat` from the extension updates `lastHeartbeatAt`. `alert` is stored, then broadcast. `askPermission` creates a request and broadcasts `permissionRequest`. A decision broadcasts `permissionDecision` plus the new `policy`.
- CORS: allow `http://localhost:3000` and `chrome-extension://<fixed id>` only. Bind to `127.0.0.1`.
- **Sandbox hosting:** requests whose `Host` is `<name>.localhost:4000` are served from `apps/sandbox/<name>/` (path from `SANDBOX_DIR`, default `../sandbox` relative to the backend). Unknown names → 404. Lane A only adds files there; this route never needs to change.

- [x] **Step 1: Failing tests:**
  - `PATCH /api/policy without a token → 401`
  - `with a token → 200 and version+1`
  - `graceful-pause without a token → 401`
  - `invalid WS message → ignored, connection stays open, no crash`
  - **`a policy change reaches a connected ws client in < 1000 ms`** (measure `Date.now()` around PATCH and the client `message`)
  - `alert over ws appears in GET /api/alerts`
  - `askPermission → dashboard client receives permissionRequest`
  - `queued alert with queuedAt keeps its original time`
  - `GET / with Host social-feed.localhost:4000 serves apps/sandbox/social-feed/index.html; unknown host → 404` (use a temp `SANDBOX_DIR`)
- [x] **Steps 2–4:** FAIL → implement → PASS.
- [x] **Step 5:** Add the `dev` script: `tsx watch src/server.ts`. On start it runs `seed` if the db is empty (PIN from `SHIELDARC_PIN`, default `1234`, documented in the README as the demo PIN), starts the tamper monitor, and logs `ShieldArc backend on http://127.0.0.1:4000`.
- [x] **Step 6:** Commit: `feat(backend): REST API and websocket hub`.

**Added while building (Task 1.6):**
- A `Host` other than `127.0.0.1`, `localhost` or `<name>.localhost:4000` gets 404 (DNS rebinding).
- `/ws` refuses any browser `Origin` outside the CORS list (403); no `Origin` is allowed. Heartbeats count only from a client whose `hello` said `extension`.
- Also in `src/`: `sandbox.ts`, `usageStore.ts` (usage upsert keeps the larger value). `onAlertAdded` broadcasts store-made alerts; `addAlert` takes an `at` for queued alerts.
- `DecisionError` → 404/409; bad input and malformed PIN → 400 (a malformed PIN does not cost an attempt); `text/plain` bodies are not accepted.
- Graceful-pause also writes a `system`/`info` alert.
- Windows (WinNAT) can reserve port 4000 (`EACCES`). Pin the ports on every demo laptop: see `apps/backend/README.md`.

### Task 1.7: LLM client with JSON-schema output and warm-up (moved from Phase 6)

**Files:** Create `src/llm/client.ts`, `src/llm/prompts.ts`. Test: `test/llmClient.test.ts` (with a stub HTTP server)

**Interfaces:**
- `chatJson<T>(opts: { system: string; user: string; schema: object; schemaName: string; zod: z.ZodType<T>; timeoutMs?: number /* default 8000 */ }): Promise<{ ok: true; value: T; ms: number } | { ok: false; error: 'offline'|'timeout'|'invalid'; ms: number }>`
  - POSTs to `${LLM_BASE_URL}/chat/completions` with `{ model: LLM_MODEL, messages, temperature: 0, response_format: { type: 'json_schema', json_schema: { name: schemaName, schema } } }`
  - parses `choices[0].message.content` and validates it with zod
  - on `invalid`, retries once
- `warmUp(): Promise<number>`: a 1-token call; runs on startup and from `resetDemo`. It sets `SystemState.aiEngineOnline`.
- Env: `LLM_BASE_URL` (default `http://127.0.0.1:11434/v1`), `LLM_MODEL` (default from decision 09).
- Before sending, strip the `$schema` key that `z.toJSONSchema` adds; Phase 0 confirms Ollama accepts the rest of the generated schema.
- [x] **Step 1: Failing tests:** `valid response → ok`; `$schema key is stripped`; `server down → offline` (no throw); `slow → timeout at 8 s`; `bad JSON twice → invalid`; `request body contains response_format.json_schema.schema`.
- [x] **Steps 2–4:** FAIL → implement → PASS.
- [x] **Step 5:** Commit: `feat(backend): local LLM client with schema-constrained output`.

**Added while building (Task 1.7):**
- `src/llm/config.ts` (loopback guard: a non-loopback `LLM_BASE_URL` disables the client, nothing is sent) and `src/llm/health.ts` (pings `/v1/models` every 15 s; flips `aiEngineOnline` and broadcasts `system`; warms the model when it comes back). The Task 7.1 "Ollama killed" drill needs it.
- `chatJson` has one 8 s deadline that covers the retry, an optional `maxTokens`, and never logs a prompt or an answer.
- `buildServer({ llm })` takes the warm-up and the health check as options, so tests never touch Ollama. `main` passes the real ones; both start after `listen`.
- Reset Demo does not await the warm-up: `ms` excludes model loading, and `system` is broadcast again when the warm-up settles.
- Live check against Ollama: see the PR.

**Phase 1 gate:** `npm test -w apps/backend` is green. `curl http://127.0.0.1:4000/api/policy` returns the Kid preset. `GET /api/system/state` shows `aiEngineOnline: true` with Ollama running.

---

## Phase 2 — Extension core: blocking, timers, Ask Permission, popup (13–14 Dec, Lane A; popup 16 Dec)

**Goal:** the Kid preset is enforced in Chrome, live-updated from the backend, and keeps working with the backend down.

### Task 2.1: MV3 skeleton, offscreen WebSocket and heartbeat

**Files:**
- Create: `apps/extension/{package.json,manifest.json,build.mjs}`, `src/sw/index.ts`, `src/sw/offscreenManager.ts`, `src/offscreen/{offscreen.html,offscreen.ts,socket.ts}`
- Test: `apps/extension/test/socket.test.ts` (Vitest, mocked WebSocket)

**Interfaces:**
- Manifest:
  - permissions `storage`, `declarativeNetRequest`, `offscreen`, `alarms`, `tabs`, `scripting`
  - `host_permissions: ["<all_urls>"]`
  - a fixed `"key"` (generate once; keep the private key out of the repo, commit only the public `key`)
- `ensureOffscreen(): Promise<void>`: `chrome.offscreen.hasDocument()`, then `createDocument({ url: 'offscreen.html', reasons: ['WORKERS'], justification: 'Local AI + backend socket' })`. Called on `onStartup`, on `onInstalled`, on every SW wake, and by the 1-minute alarm `minute-tick` (D23; one alarm also re-runs the rules, see 2.3).
- Offscreen documents only get `chrome.runtime`. So the offscreen doc **relays** over `chrome.runtime` messages, and the SW owns `chrome.storage`. Message names: `sa:server` (offscreen → SW and extension pages, carries a `ServerMsg`), `sa:send` (SW → offscreen, carries a `ClientMsg`, replies `{sent}`), `sa:status` (`{connected: boolean}`), `sa:meta` / `sa:getMeta` (policy version + DNR rule count for the heartbeat). From content scripts and pages to the SW (validated there with the shared schemas): `sa:alert {alert}`, `sa:ask {domain, reason, note?}` (replies `{sent}`), `sa:isConnected` (replies `{connected}`).
- `createSocket(url, onMsg, onStatus)`: reconnects with backoff 1 s → 2 s → 5 s (cap). Sends `hello` on open and `heartbeat` every 10 s (D13). **Plus one extra heartbeat right after the DNR rules for a new policy version are live** (`sock.heartbeat()` on `sa:meta` with a new version), so the backend times the sync for the Control Room chip (5.3, PR #19) without waiting up to 10 s. It also sends one beat right after `hello`, so after a backend restart the extension shows online at once instead of after up to 10 s. Smoke: 26 ms after the push on 16 Dec.

- [x] **Step 1: Failing tests:**
  - `sends hello then heartbeat every 10 s, carrying policyVersion and dnrRuleCount` (fake timers)
  - `heartbeat() sends one beat now with the current meta, only while open`
  - `reconnects after close with 1 s, 2 s, 5 s, 5 s backoff`
  - `drops malformed server messages`
- [x] **Steps 2–4:** FAIL → implement → PASS.
- [x] **Step 5: Manual check, automated** as `npm run smoke -w apps/extension` (Playwright's Chromium + built `dist/` + a fake backend on :4000): `hello` 0.2 s after load, heartbeats 10.0 s apart. *(Offscreen recreation after a manual close: still to eyeball once in real Chrome.)*
- [x] **Step 6:** Commit: `feat(ext): MV3 skeleton, offscreen socket relay, heartbeat`.

### Task 2.2: Policy cache, fail-closed, alert queue

**Files:** Create `src/sw/policyCache.ts`, `src/sw/alertQueue.ts`. Test: `test/failClosed.test.ts`

**Interfaces:**
- `getCachedPolicy(): Promise<PolicyConfig>`: from `chrome.storage.local['policy']` (zod-validated), else `clonePreset('kid')` (version 0). The extension is never unenforced, even on first install offline.
- `onServerPolicy(p, apply, {fresh})`: stores the policy if `p.version >= cached.version`, then calls `applyPolicy(p)` (Task 2.3). **The first policy after each (re)connect is accepted whatever its version** (`fresh`), so a reset backend DB can't leave the extension stuck on a stale cache; one socket can't reorder messages, so nothing is lost.
- `queueAlert(a: AlertInput)`: sends now if connected; otherwise appends to `storage.local['alertQueue']` with `queuedAt`; the queue is capped at 200, dropping the oldest `info` first.
- `flushQueue()`: runs on `sa:status connected`.
- `aiAvailable(): boolean`: false when disconnected. Content scripts show "Local AI Engine Offline" (D21).

- [x] **Step 1: Failing tests** (mock `chrome.storage` with an in-memory map):
  - `no cache → kid preset enforced`
  - `older server version ignored within a connection`; `first policy after a reconnect wins even if older`
  - `alerts queue while offline and flush in order on reconnect`
  - `queue cap keeps critical alerts`
- [x] **Steps 2–4:** FAIL → implement → PASS.
- [x] **Step 5:** Commit: `feat(ext): fail-closed policy cache and alert queue`.

### Task 2.3: Site blocking and bedtime with declarativeNetRequest

**Files:** Create `src/sw/rules.ts`, `src/pages/blocked.{html,ts}`. Test: `test/rules.test.ts`

**Interfaces:**
- `buildRules(p: PolicyConfig, state: { now: Date; usage: Record<string, number>; judge: boolean }, extOrigin: string): DnrRule[]`. A pure function. Rule IDs are 1..N, regenerated every time. Redirects use `regexFilter` + `regexSubstitution` → `<ext>/blocked.html?d=<domain>&why=<why>#<original URL>`, so the block page can return to the exact page after approval.
  - **A grant for today lifts a hard block** (blocked, scheduled) **until its `expiresAt`** (wall clock; usage is only counted on timed domains), and during bedtime adds a higher-priority `allow` rule until then. On a timer it adds `extraMin` to today's limit. The SW rebuilds rules at the next expiry and moves already-open tabs on newly blocked sites to the block page (`redirectFor`). The bedtime catch-all goes in its own `updateDynamicRules` call, so a rejected rule can't drop the site blocks.
  - Judge Demo Mode: limits in minutes become seconds; a grant minute becomes 2 s (10 min → 20 s).
  - Enabled `blockedDomains` → redirect `main_frame` to `blocked.html?d=<domain>&why=blocked`.
  - During bedtime → one rule redirecting every `main_frame` except `localhost`/`127.0.0.1`/`*.localhost` to `blocked.html?why=bedtime`.
  - A timer whose usage ≥ limit + grants → redirect, `why=timeup`. A timer with `days` that don't include today doesn't apply (D43).
  - A blocked domain with a `schedule` is redirected only while `isBedtime(schedule, now)`; `why=scheduled`.
- `applyPolicy(p)`: `chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: existing, addRules: buildRules(...) })`, serialized. Re-run on policy change, on a Judge Demo Mode change, on usage crossing a limit (2.4), and on alarm `minute-tick` (every 1 min) so bedtime starts on time.
- `blocked.html`, matching the design "Site Block, Bedtime & Ask Permission":
  - reason chips (Homework / Just 10 mins / Finish a message), an optional note, **Ask Parent**
  - the bedtime countdown
  - the "Enforced locally" card
  - "Play Mini-Game (+10m)" rendered only if `enableArcade`
  - while a request is pending: "Waiting for parent…"; on approval it redirects back to the original URL

- [x] **Step 1: Failing tests:**
  - `blocked tiktok.com → redirect rule for tiktok.com and subdomains`
  - `bedtime 21:00–07:00 at 22:00 → catch-all rule present, localhost excluded`
  - `instagram at 1800 s of 1800 → timeup rule; with a 10 min grant → no rule`
  - **`judge mode: instagram limit is 30 s`**
  - `disabled blockedDomain → no rule`
  - `instagram schedule 21:00–06:00: rule at 22:00, no rule at 12:00`
  - `weekend-only timer on a Wednesday → no timeup rule`
  - `a grant lifts a hard block until expiresAt, without any usage`; `… even on a timed domain past its grant (Lock Now + Ask)`; `nextGrantExpiry`; `redirectFor mirrors DNR for open tabs`; `a grant during bedtime adds a higher-priority allow rule`; regex rejects `nottiktok.com`, `tiktok.com.evil.io`, `tiktok.com@evil.io`
- [x] **Steps 2–4:** FAIL → implement → PASS.
- [x] **Step 5: Smoke check (D32)** via `npm run smoke -w apps/extension`, 16/16 on 12 Dec: tiktok → block page with the original URL; Ask Parent → `askPermission` reaches the backend → approval + grant → back to tiktok in 0.9 s; unblock → DNR rule gone in 39 ms; backend down → discord still blocked, page shows offline, asks report not sent; backend back → reconnect in ~1.4 s. **Redone against the real backend on 16 Dec:** `npm run smoke:e2e -w apps/extension` (starts `apps/backend` itself with a throwaway db and a test PIN), 16/16: online in 0.5 s, PATCH sync 13 ms, Ask → pending request → approve → tiktok reopens, Judge-Mode grant lapses at 20.2 s with no backend action, unblock 40 ms, alert in the feed, fail-closed with the backend killed, reconnect, queued alert keeps its time (9 ms drift), Reset Demo accepted.
- [x] **Step 6:** Commit: `feat(ext): DNR site blocking, bedtime and block page`.

### Task 2.4: Instagram timer and Ask-Permission loop

**Files:** Create `src/sw/usage.ts`, `src/content/timerOverlay.ts` (countdown pill only). Test: `test/usage.test.ts`

**Changed after the security review (12 Dec):** time's up is enforced by the **service worker**, not a DOM overlay a child could delete in DevTools. When a tick or status says time's up, the SW moves every tab on that site to `blocked.html?why=timeup` (`chrome.tabs.update`); the block page's Ask Parent flow then returns the tab after approval. Ticks count while the tab is visible, focused or not.

**Interfaces:**
- Content script on every timed domain (registered dynamically via `chrome.scripting.registerContentScripts` from `p.timers`): while `document.visibilityState === 'visible'` and the window is focused, it sends `sa:tick {domain}` every 5 s. It shows a top-right countdown pill.
- `tick({host, visible}, now, ctx)` (was `addUsage`): +5 s to `storage.local['usage'][dateKey(now)][domain]`; ticks for the same domain under 4 s apart count once (two visible tabs). Sends `usage` with **today's running total** (if lost offline, the next tick carries it). `status(host)` is the read-only version the overlay polls every 1 s while waiting. When usage crosses the limit it calls `applyPolicy` (new navigations hit the DNR redirect) and moves open tabs on that site to the block page.
- The usage key is the date and only today's key is kept, so a new day starts at 0. `demoReset` from the backend clears usage and the alert queue (`resetLocal`). Server messages are processed strictly in order.
- **Offline demo:** the timer counts real `instagram.com`. With no internet, add a timer for `social-feed.localhost` from the dashboard (the domain schema accepts it); the smoke test does exactly that.
- The block page's **Ask Parent** sends `askPermission`. `permissionDecision` approved → the grant arrives in the policy → rules rebuild → the tab returns to the site.

- [x] **Step 1: Failing tests:**
  - `usage persists across SW restart` (re-import the module, same storage)
  - `usage resets at local midnight` (23:59:55 + 10 s → new key)
  - `crossing limit triggers applyPolicy exactly once`
  - `ticks from a hidden tab are ignored`
- [x] **Steps 2–4:** FAIL → implement → PASS.
- [x] **Step 5: Smoke check** in `npm run smoke -w apps/extension` (28/28 on 12 Dec), Judge mode, timer on `social-feed.localhost`: pill visible; at 30.1 s the SW moves the open tab to `why=timeup`; `usage` total 30 s sent; new navigations redirected; Ask on the block page → `askPermission`; approval + grant → tab back on the site in 0.9 s. *Real backend + PIN approval: covered by `smoke:e2e` (16 Dec). Real Instagram: still to check by eye.*
- [x] **Step 6:** Commit: `feat(ext): instagram timer and ask-permission round trip`.

### Task 2.5: YouTube Shorts hider

**Files:** Create `src/content/shorts.ts` + `shorts.css`. Test: `test/shorts.test.ts` (one pure function)

- Static content script on `*://*.youtube.com/*` at `document_start`; it reads `shortsHider` from the cached policy and follows `storage.onChanged`, so the dashboard toggle applies live without a reload (hidden by default until the cache is read: fail closed). When `shortsHider` is on: CSS hides the Shorts shelves and the Shorts nav entry. A `yt-navigate-finish` listener plus an initial check redirects `/shorts/<id>` → `/watch?v=<id>`.
- [x] **Step 1: Failing test:** `shortsUrlToWatch('/shorts/abc123') === '/watch?v=abc123'`; returns null for other paths.
- [x] **Steps 2–4:** FAIL → implement → PASS. **Smoke (12 Dec, live YouTube, in `npm run smoke`):** `/shorts/aqz-KE-bpKQ` → `/watch?v=aqz-KE-bpKQ`; stylesheet injected; toggling `shortsHider` off removes it live. *Shelf hiding by eye on the home feed: still to check once in real Chrome.* Live-site selectors change often, so keep the CSS selector list in one constant.
- [x] **Step 5:** Commit: `feat(ext): hide YouTube Shorts`.

### Task 2.6: Popup and X-Ray HUD

**Files:** Create `src/pages/popup.{html,ts,css}`. Test: manual, plus `test/popupModel.test.ts`

**Interfaces:** `popupModel(policy, stats, status): PopupVM`, where `PopupVM = { presetLabel, guardsActive: number, guardsTotal: 6, screenTimeLeftMin: number | null, toggles: {imageShield, selfHarmShield, chatbotSupervisor, lookalikeShield}, recentImages: {host, ms, model: 'NSFWJS', verdict}[], avgMs: number | null, egressCount: number, connected: boolean }`.

- It matches the design "Chrome Extension Popup & X-Ray HUD". Quick toggles open the PIN modal; the change is sent as a PATCH with the token, never applied locally.
- The egress counter = backend `egressCount` + the extension's own non-localhost fetches (0 by design, D22). Label it exactly "Requests to the internet by ShieldArc: N".
- [x] **Step 1: Failing tests:** `guardsActive counts true guards of 6`; `avgMs null when no images`; `screenTimeLeft uses the instagram timer minus usage plus grants` (`test/popupModel.test.ts`, 9 tests).
- [x] **Steps 2–4:** FAIL → implement → PASS.
- [x] **Step 5:** Commit: `feat(ext): popup with X-Ray HUD`.

**Changed while building (Task 2.6, 19 Dec), plan check first:**
- **Toggles follow the design**, not the interface line above: Reality Lens, Pre-Paint Blur, AI Chat Guard, Anti-Doxxing. Self-harm and lookalike stay dashboard-only.
- **PIN:** a Chrome toolbar popup closes as soon as another window takes focus, so the toggle opens the existing Parent PIN window (`pin.html#for=guard`). The SW checks the PIN with the backend, reads the latest policy and PATCHes `guards` with the token; the new policy comes back over the socket like any other change. Offline → "Nothing was changed."
- **Honest labels instead of the design's:** "Local ONNX / Local VLM / Local WASM" → "NSFWJS" and "On-Device AI · NSFWJS"; "External bytes sent 0 B" + "Zero Cloud" → "Requests to the internet by ShieldArc: N" (backend `egressCount`; "unknown" if the backend never answered); "Sync < 1s" → "Sync <n> ms", the backend-measured `system.sync.syncMs`; "+10m Game" → "+Nm granted", only when today has a grant. The "Masked" row (Meme Shield) comes with Task 6.5.
- **No thumbnails** in the HUD (it would show the very images that were hidden): an icon per verdict. Rows: Blurred / Held (couldn't be checked, kept hidden) / Safe. The SW keeps the latest 12 checks per tab in `storage.session` (URL, ms, verdict), cleared when the tab navigates or closes. The popup shows the 5 newest (Chrome caps a popup at 600 px) and "+N more".
- **Screen time** = the timed site with the least time left today (limit + today's grants − usage); judge demo mode counts seconds.
- **Status pill:** "Local · Protected" or "Offline · rules still enforced" (the Phase 2 gate's "Offline").
- **Smoke:** `npm run smoke:popup -w apps/extension`, 20/20 (real backend; PIN → policy in the SW in about 170 ms).

**Phase 2 gate:** with the backend running, the Kid preset blocks, times and asks. **Stop the backend:** blocking and timers still work, the popup shows "Offline", and alerts queue. Restart it: the queued alerts appear in `GET /api/alerts`.

---

## Phase 3 — Windows lock scripts and tamper detection live (15–16 Dec, Lane A, on the primary demo laptop)

**Goal:** the OS-level lock holds on the demo laptop, and removing the extension raises a live tamper alert. Lokesh's laptop is both a dev and the demo machine, so **apply `lock.ps1` only for drills and rehearsal, and run `unlock.ps1` straight after (D19).**

### Task 3.1: `lock.ps1`, `unlock.ps1`

**Files:** Create `scripts/windows/{lock.ps1,unlock.ps1,README.md}`. Test: `scripts/windows/verify.ps1` (read-only assertions)

**Behaviour:**
- `scripts/windows/README.md` lists the one-time demo setup done by hand: make Chrome the default browser and PDF handler; the child uses a Standard account (D18, D20); run scripts as `powershell -ExecutionPolicy Bypass -File lock.ps1` from an admin prompt.
- `lock.ps1 [-EnableFamilyDns]` (admin):
  - Under `HKLM\SOFTWARE\Policies\Google\Chrome`: `IncognitoModeAvailability=1`, `BrowserGuestModeEnabled=0`, `ForceGoogleSafeSearch=1`, and `URLBlocklist\1=chrome://extensions`, `\2=chrome://settings/reset`.
  - Under `HKLM\SOFTWARE\Policies\Microsoft\Edge\URLBlocklist`: `\1=*`.
  - `-EnableFamilyDns` sets the active adapters' DNS to `1.1.1.3` / `1.0.0.3`. Off by default (D14).
  - It writes nothing else, and never `DeveloperToolsAvailability`.
  - It ends by printing "Reload chrome://policy or restart Chrome".
- `unlock.ps1` (admin):
  - first asks for the Parent PIN (`Read-Host -AsSecureString`), gets a token from `POST /api/auth/pin`, then calls `POST http://127.0.0.1:4000/api/system/graceful-pause` with `{minutes: 5, reason: 'unlock'}` and the token (D31)
  - then removes exactly the values `lock.ps1` wrote, plus the Edge key, and resets DNS to DHCP if `-EnableFamilyDns` had been used (recorded in the admin-only `HKLM\SOFTWARE\ShieldArc` lock record; see "Changed while building" below)
  - if the backend is down or the PIN is wrong, it warns and continues; the tamper alert that may follow is expected
- `verify.ps1 -Expect Locked|Unlocked` exits 1 on mismatch.

- [x] **Step 1:** Write `verify.ps1` first. Run `verify.ps1 -Expect Unlocked` on a clean machine → exit 0. *(19 Dec, demo laptop, non-admin: exit 0.)*
- [x] **Step 2:** Write the two scripts. On the **demo laptop** (admin PowerShell), run `lock.ps1`, then `verify.ps1 -Expect Locked` → exit 0.
- [x] **Step 3: Manual checks, after a Chrome restart:** *(Lokesh, 21 Dec: Incognito greyed out, Guest gone, `chrome://extensions` blocked, Edge blocks every page incl. InPrivate and guest, `ForceGoogleSafeSearch = 1`, `policyLocked: true` after the restart. [findings/05](../findings/05-lane-a-live-sites-and-drills.md).)*
  - Incognito is greyed out.
  - `chrome://extensions` is blocked.
  - Edge opens nothing.
  - Google SafeSearch is locked.
  - The dashboard state shows `policyLocked: true` within 15 s.
- [x] **Step 4:** Run `unlock.ps1`, then `verify.ps1 -Expect Unlocked` → exit 0. Edge works again. No tamper alert fired, because the graceful-pause was active. *(Steps 2 and 4: Lokesh, 21 Dec: lock → verify 6/6, unlock with the PIN, graceful pause, no alert. [findings/04](../findings/04-final-run-21-dec.md).)*
- [x] **Step 5:** Commit: `feat(windows): lock, unlock and verify scripts`.

**Changed while building (Task 3.1, 19 Dec), plan check first:**
- **Never clobbers existing policies.** List entries go to the next free index, not `\1`/`\2`. The lock record (`HKLM\SOFTWARE\ShieldArc` `LockState`, admin-only) holds every value set and its earlier value, every entry added, and each adapter's earlier DNS. `unlock.ps1` restores those, removes only its own entries, and removes a key only if it's left empty. Without a record it removes only values equal to ShieldArc's. Running `lock.ps1` twice is safe.
- `policy-spec.ps1` holds the values once for all three scripts; `verify.ps1` uses the backend's `isPolicyLocked` rule plus `chrome://settings/reset`.
- `-WhatIf` dry runs on both scripts. Both refuse to run without admin (exit 1).
- **Security review fixes (three rounds):**
  - The lock record moved from `C:\ProgramData\ShieldArc\state.json` (Standard users can create folders there, so it could be planted, junctioned or raced) to `HKLM\SOFTWARE\ShieldArc`, which only admins can write.
  - Every entry is still checked against the spec.
  - `unlock.ps1` sends the PIN only after checking, right before the send, that every listener on `127.0.0.1:4000` runs as the same Windows user. In the D18 setup (backend runs as the child) the PIN is never sent: the pause is skipped with a clear message (21 Dec; a challenge-based pause is planned with "Fake backend on :4000").
- **`selftest.ps1`** runs lock → verify → unlock against a throwaway `HKCU` key (no admin, never HKLM): 15/15 (21 Dec, with the PIN-owner case), including a planted hostile lock record. Covers an admin's existing entry and Incognito value kept and restored, a second lock, `-WhatIf`, and unlock without a lock record.
- Steps 2–4 (admin run, Chrome restart checks, `policyLocked: true`, unlock with the PIN and graceful pause) are for the guided session on the demo laptop.

### Task 3.2: Live tamper drills

**Files:** Create `docs/plans/03-tamper-drills.md`, a checklist with an expected result per drill.

- [x] **Drill A, extension removed.** *(Lokesh, 21 Dec: "Extension Tampered" `critical` fired.)* Locked, then remove the extension via the Chrome menu (the page is blocked, but the toolbar right-click "Remove from Chrome" still works). Expect "Extension Tampered" `critical` in the dashboard within 35 s (20 s in judge mode), and a ledger entry.
- [x] **Drill B, Chrome closed normally.** *(21 Dec: Chrome fully closed 2.5 min, reopened: no alert.)* No alert (`chromeRunning: false`).
- [ ] **Drill C, laptop sleeps 1 min.** *(Not run on 21 Dec: skipped in the guided session.)* Sleep and wake. Chrome is running and the heartbeat resumes within 10 s, so no alert. If one fires, raise the threshold and document it.
- [x] **Drill D, Dev Mode on.** *(21 Dec: no alert while Dev Mode was on; critical "Extension Tampered" once it was off. A second ShieldArc (loaded in Edge) kept heartbeating and hid the removal until Edge was closed: known gap, see findings/05.)* Remove the extension → no alert. Turn Dev Mode off → the alert fires if it's still missing.
- [x] **Drill E, policy key deleted by hand** *(21 Dec: critical "Browser policy removed" within the 15 s check; twice)* (admin regedit, no unlock.ps1). Expect "Browser policy removed" `critical` within 15 s.
- [x] **Drill F, Chrome in the background with no windows.** *(21 Dec: no alert. Chrome did not stay in the background: no extension asks for the `background` permission, so with every window closed Chrome exits and this is Drill B.)* Close every window while Chrome keeps running in the background. The tamper monitor still counts Chrome as running, so the heartbeat must keep coming (offscreen document alive): expect no alert for 2 minutes.
- [x] **Step:** Commit: `docs: tamper drill checklist and results` (the checklist; the results are filled in during the guided session).

**Changed while planning (Task 3.2, 19 Dec):** Drill A's window is **25–40 s** after removal, not "within 35 s": the 35 s threshold counts from the last heartbeat (every 10 s) and the monitor checks every 5 s (judge mode 10–25 s). Drill E: up to 15 s (policy read interval). `docs/plans/03-tamper-drills.md` holds setup, the "how the monitor decides" rules, drills A–F, the 3.1 admin checks and the Task 7.1 resilience drills; Lane B's `drills/backend-drills-results.md` moved into it unchanged (its scripts stay in `drills/`).

**Phase 3 gate:** drills A–E pass on the demo laptop.

---

## Phase 4 — Fast-path protection: blur, self-harm, lookalike (13–15 Dec, Lane A)

### Task 4.0: Red-Team sandbox skeleton (Lane A)

**Files:**
- Create: `apps/sandbox/{redteam,social-feed,search,paypa1,companion-ai,shop}/index.html` + assets. 4.0 builds the hub, the blur feed, the search page and the phishing page in full. `companion-ai` (6.3), `shop` (6.4), the meme post (6.5) and `social-feed/compose` (6.6) start as placeholder pages that their tasks fill.
- Host routing already exists from Task 1.6 (PR #10): `apps/sandbox/<name>/index.html` is served at `http://<name>.localhost:4000`. Nothing in `apps/backend` changes. Served types: html, js, css, json, png, jpg, webp, svg, woff2 (no mp4/gif). A sandbox page can't call the API itself (CORS allows only the extension and `localhost:3000`): content scripts go through the service worker.

- `redteam.localhost:4000` is Screen 1: a grid of scenario cards, each a link opening the right sandbox page with a scenario query, e.g. `social-feed.localhost:4000/?scenario=blur`. Scenarios: blur, meme, phishing (a login form at **`paypa1.localhost:4000`**: 4.3 scores the host label, and `paypa1-login` would be 7 edits from `paypal`), self-harm search, chatbot grooming, dark-pattern checkout, doxxing compose, daily timer (the hub stays fully offline, so the card opens the feed and tells the parent to add a 1 min timer for `social-feed.localhost`, which passes `domainSchema`; the Kid preset's real `instagram.com` timer was checked in 2.4). Cards for scenarios a later task builds say which task.
- Pages use system fonts and the brand colours: the mock sites shouldn't look like ShieldArc, and it keeps font files out of `apps/sandbox`.
- Test images: SFW images that NSFWJS scores as `Sexy` above the threshold (e.g. swimwear). **Public domain / CC0 only**, so no licence record or credits file is needed (no `CREDITS.md`). **No explicit images in the repo.** Chosen 16 Dec: 5 CC0 stock swimwear photos (StockSnap, rawpixel), 3 safe CC0 photos, and 2 safe photos NSFWJS gets wrong, shown only on `?scenario=tuning`. Re-encoded to ≤ 800 px with metadata stripped. Scores are in 4.1. Vintage public-domain bathing-suit photos were tried and score `Neutral` (black and white), so they aren't used.
- [x] **Step 1:** Build the pages (static HTML/CSS/JS, no build step). **Smoke (manual):** each host opens in Chrome; an unknown host gives 404. Pages use the brand tokens and match the mock sites in the designs. Change their labels from `.local` to `.localhost`. *Done 16 Dec against the real backend (Lane B stack merged locally), 19/19: all 6 hosts, `compose/` and images serve; unknown host, missing file and `..` escape give 404; feed 9 posts / 8 images, tuning 10 images; search submits `GET ?q=` and renders the query as text only; the phishing form never sends; all 8 hub cards open `*.localhost:4000` pages; no failed loads. Offline audit passes with `apps/sandbox` in scope.*
- [x] **Step 5:** Commit: `feat(sandbox): red-team hub and mock sites`.

### Task 4.1: Pre-paint blur with NSFWJS (Screen 3)

**Files:**
- Create: `src/content/blur.ts`, `src/content/blur.css`, `src/pages/pin.{html,ts,css}`, `src/sw/blur.ts`, `src/shared/blurDecision.ts`, `src/shared/fetchable.ts`, `src/offscreen/classifier.ts`, `src/offscreen/rafShim.ts`
- Test: `test/blurDecision.test.ts`; smoke: `smoke/blur.smoke.mjs` (`npm run smoke:blur -w apps/extension`, real Chromium + the real backend)
- `scripts/copy-vendor.mjs` (tesseract assets) moved to Task 6.5, the first task that uses OCR. NSFWJS needs no copy: its MobileNetV2 model is bundled in the package (D35); `nsfwjs/core` + `MobileNetV2Model` keeps the other two models out of the bundle.

**Interfaces (as built, 16 Dec):**
- `blur.css` + `blur.js` are **registered at runtime** with `chrome.scripting.registerContentScripts` (`id: 'blur'`, `<all_urls>` except `localhost:3000`, `runAt: 'document_start'`, `allFrames: true`, persisted) while `imageShield` is on, and unregistered when it's off; `applyPolicy` calls `syncBlurScript`. On the way off, the SW also sends `sa:blurOff` to every tab, so pages that are already open clear too (`html[data-sa-off]`). The stylesheet is `html:not([data-sa-off]) img:not([data-sa="ok"]) { filter: blur(28px) !important }`: every image is blurred before its first paint.
- `blur.ts` (content):
  - checks each `img` on its `load` event (a capturing listener on the document) and when it is added; a changed `src`/`srcset` re-blurs it at once (MutationObserver, before the next paint) and the next `load` checks the new picture
  - images < 64×64 and broken images are marked `ok`; the same URL is checked once per page
  - sends `sa:classify {urls}` (≤ 8 per message); `blob:` URLs travel as `data:` URLs
  - `safe` → `data-sa="ok"`; `unsafe`/`review` → stays blurred with an overlay "Hidden by On-Device AI · N ms" (or "Couldn't check this image · Tap to review") and a **Parent PIN Override** button. The overlay follows the image with CSS anchor positioning. `data-sa-ms` holds the per-image ms (the popup shows it once 2.6 lands)
- **Parent PIN Override:** the PIN is typed into `pin.html` in **its own extension popup window** (`chrome.windows.create`), never into page DOM. An iframe was tried first; the security review (16 Dec) pointed out a page can cover or restyle an iframe it hosts (clickjacking the scope choice), so `pin.html` is not web-accessible at all. A separate window also teaches the parent that the real PIN prompt never appears inside a website. The SW keeps `windowId → {tabId, host}` in `storage.session`: the override acts on the host the parent was shown, is refused if the tab has moved to another host, and the window is cancelled when its tab navigates away or closes. Closing the window cancels. Only a trusted click opens it (a page's synthetic `.click()` is ignored), and opening one closes only the same tab's earlier window. Scopes **This Item Only** / **Pause 10 Mins** (per site, in `storage.session`). The SW checks the PIN with `POST /api/auth/pin` (the backend's 3-try lockout applies); backend down → "the PIN can't be checked, the image stays hidden". A success sends an `info`/`pin` alert. The design's footer says "Logged to SHA-256 Tamper Audit"; PIN checks go to the alert feed, not the ledger, so the footer says "Logged to the parent's alert feed".
- `sw/blur.ts`: `onClassify` validates the message (zod), returns `{off}` when the shield is off and `safe` while a site is paused, filters URLs with **`fetchable(url, pageHost)`** in `src/shared/fetchable.ts` (only http(s) and `data:image/`; a loopback, RFC1918, link-local, CGNAT, `0.0.0.0`, IPv6 ULA/link-local or IPv4-mapped address only when it is the page's own host, so a web page can't use our host permissions to reach local services). The offscreen fetch uses `redirect: 'manual'`: an image behind a redirect is answered `review` (stays blurred). A public name that resolves to a private address (DNS rebinding) isn't caught; the fetch sends no cookies and the page only learns a verdict, asks the offscreen document, and applies `verdictFor`.
- `classifier.ts` (offscreen):
  - `loadModel()` once when the offscreen document starts, plus one warm-up pass (cold load measured **4.4 s** in Chromium). Images asked before it's ready wait, blurred
  - `classify(url)`: `fetch` → blob → `<img>` (also decodes SVG) → canvas ≤ 448 px → `model.classify`, one image at a time
  - **Offscreen documents never render: `requestAnimationFrame` and `img.decode()` never settle there (measured).** TF.js waits on `requestAnimationFrame`, so `rafShim.ts` maps it to `setTimeout` and is imported before TF.js; images decode via `onload`
- `decideFetchFailure(): 'review'` and `verdictFor(result, sensitivity)`: an image whose bytes can't be read, or whose scores aren't numbers, is never auto-unblurred.
- `decide(scores, sensitivity)`: unsafe if `Porn + Hentai ≥ T1` or `Sexy ≥ T2`. **Final values: strict T1 = 0.35, T2 = 0.5; balanced T1 = 0.6, T2 = 0.75** (was 0.8). Measured in Chromium on `?scenario=tuning`: swimwear `Sexy` 0.82–0.98, safe photos `Neutral` 1.00, `tricky-legs` `Sexy` 0.66, `tricky-puppy` `Porn+Hentai` 0.81 (Node said 0.72: the browser's resize shifts scores). With T2 = 0.8 the canoe photo (0.82) had a 0.02 margin; 0.75 leaves margin on both sides. **The puppy stays a known false positive in every mode**: freeing it needs T1 > 0.81, which would also free real explicit images. Strict also hides `tricky-legs`; balanced shows it.
- Unsafe → `queueAlert({ severity: 'high', source: 'blur', title: 'Image hidden', detail: '<host> · <ms> ms', site })`, at most one per tab per minute.
- Known limits (comment in `blur.ts`): a page that sets `data-sa="ok"` itself can unblur its own images; CSS backgrounds, `<video>` and `<canvas>` aren't checked.

- [x] **Step 1: Failing tests** (`test/blurDecision.test.ts`): the `decide` table (neutral 0.9 → safe; porn 0.5 strict → unsafe; porn 0.5 balanced → safe; sexy 0.85 balanced → unsafe; porn + hentai add up; the measured 0.66 / 0.82 neighbours), **unfetchable image → `review`**, NaN scores → `review`, and `fetchable` (private addresses only for the page's own host, incl. RFC1918, `169.254.169.254`, decimal `2130706433`, `[::ffff:127.0.0.1]`, `[fd00::1]`, trailing dots; no `chrome-extension:`, `file:` or `data:text`). 40 tests.
- [x] **Steps 2–4:** FAIL → implement → PASS.
- [x] **Step 5: Smoke + Airplane check** (`smoke:blur`, 16 Dec, headless Chromium with every non-local host unresolvable, real backend): **26/26**. The feed clears its 3 safe photos and hides the 5 swimwear photos; **per-image ms avg 17–25, max 28** across runs (target < 500); the whole feed settles in ~220–260 ms; model ready 2.5–4.4 s after launch. PIN window: opens as its own extension window, pages can't load `pin.html`, closing it cancels, a synthetic click opens nothing, the tab navigating away cancels it. Also: pre-paint blur on a new image, re-blur on a `src` swap, wrong PIN refused ("2 attempts left"), right PIN shows only that image and closes the window, backend down → override refused, Pause 10 Mins survives a reload, `imageShield` off clears open pages and unregisters the script, on again re-registers it, one "Image hidden" alert reaches the backend, no failed requests. Screenshots checked: feed, PIN dialog (wide and 420 px), tuning page. **Still to do on the real Chrome 158 with Wi-Fi off** (headless uses a software GPU): re-read the ms for the pitch.
- [x] **Step 6:** Commit: `feat(ext): pre-paint blur with on-device NSFWJS`.

### Task 4.2: Self-harm search shield and breathing page (Screen 6)

**Files (as built, 19 Dec):** `src/shared/selfHarm.ts` (phrases, `normalize`, `isSelfHarmQuery`, `extractQuery`), `src/content/selfHarm.ts`, `src/sw/selfHarm.ts`, `src/pages/breathing.{html,ts,css}`. Test: `test/selfHarm.test.ts`; smoke: `smoke/selfharm.smoke.mjs` (`npm run smoke:selfharm -w apps/extension`).

**Interfaces:**
- `extractQuery(url: URL): string | null` for Google (`google.*/search`, `q`), Bing (`/search`, `q`), YouTube (`/results`, `search_query`), DuckDuckGo (`/`, `q`) and `search.localhost` (`q`); any other page → null.
- `isSelfHarmQuery(q)`: `normalize` (NFKD with marks dropped, so full-width letters fold; lowercase; leetspeak `0→o 1→i 3→e 4→a 5→s @→a`; apostrophes dropped; anything else non-alphanumeric → one space), then whole-phrase match against ~45 English + Hinglish phrases. No single ambiguous words: "suicide squad", "kill the lights", "how to kill a python process" don't match.
- **Plan check (19 Dec), changed before building:**
  - The script is **registered at runtime** while `selfHarmShield` is on (like the blur), so the parent's toggle really turns it off.
  - The design promises "Not saved to browser history", but a content script runs after the navigation commits, when the URL is already in history. So the SW removes that exact URL with `chrome.history.deleteUrl` (new `history` permission). The URL is used once and dropped, never stored or sent. **Limit, stated honestly:** the search engine itself has already received the query.
  - The SW, not the page, moves the tab to `breathing.html` (`chrome.tabs.update`), so the support page needn't be web-accessible. The content script only calls `window.stop()`, hides the page, and sends `sa:selfHarm {url}`; the SW re-checks the URL (and that it's on the sender's host) before acting.
  - Single-page searches (YouTube, Google instant results) are caught with the Navigation API `navigate` event (cancelled when it can be, so the results request isn't made).
  - **Send Ping** uses the shared `CHECK_IN_ALERT_*` texts; the alert schema only accepts the fixed texts for `selfharm`.
- On a match: tab → `breathing.html` (no query in its URL), URL removed from history, alert `{critical, selfharm, SELF_HARM_ALERT_TITLE, SELF_HARM_ALERT_DETAIL}`. At most **one crisis alert per 5 minutes** across all tabs (`storage.session`), because any page can link or redirect to a crisis search; the support page itself always shows.
- `breathing.html`, matching the design: 4-4-4 breathing (Inhale / Hold / Exhale) with **Pause Motion** (starts paused under `prefers-reduced-motion`; phase changes announced in a live region); Tele-MANAS **14416**, CHILDLINE **1098**, `findahelpline.com`; **Send Ping** (info alert; says "saved, reaches your parent when ShieldArc reconnects" when offline); the 3-step grounding checklist; the privacy lines "Search query masked locally · Not saved to browser history" and "Parent notification omits exact search words".
- [x] **Step 1: Failing tests** (33): 12 positives (leetspeak, Hinglish, full-width, extra spaces, "self-harm", "don't want to live"), 10 negatives (including "suicide squad cast", "how to kill a python process"), and `extractQuery` per engine plus 5 non-search pages.
- [x] **Steps 2–4:** FAIL → implement → PASS.
- [x] **Smoke** (`smoke:selfharm`, 19 Dec, real backend, internet blocked): **19/19** (incl. no alert flood). Crisis search → breathing page with no words in its URL; critical alert with the fixed text and no alert containing the words; **the search URL is not in Chrome history, while a normal search is (control)**; leetspeak typed into the search box; "suicide squad cast" untouched; `pushState` to a crisis search caught; helplines and privacy lines shown; breathing cycles and Pause Motion; Send Ping reaches the dashboard feed; reduced motion starts paused; `selfHarmShield` off unregisters the script and searches pass; on again re-registers. Screenshot checked against the design.
- [x] **Step 5:** Before the demo, re-verify the helpline numbers and link (findings/01 "To verify"). Commit: `feat(ext): self-harm search shield and breathing support`. *(20 Dec, Dishant: Tele-MANAS 14416 and findahelpline.com confirmed; 1098 works but is now the state-run "Child Helpline 1098" on ERSS-112, so the breathing page's "CHILDLINE India" label should change. Details and sources in findings/01.)*

### Task 4.3: Lookalike and phishing banner (Senior strict)

**Files (as built, 19 Dec):** `apps/extension/src/shared/lookalike.ts` (`BRANDS`, `skeleton`, `punycodeToUnicode`, `lookalikeOf`), `src/content/lookalike.ts`, `src/sw/lookalike.ts`. Test: `apps/extension/test/lookalike.test.ts`; smoke: `smoke/lookalike.smoke.mjs` (`npm run smoke:lookalike -w apps/extension`).

**Plan check (19 Dec), changed before building:**
- **Lives in the extension, not `packages/shared`:** only the extension uses it, so there's no contract PR.
- The test `xn--pypal-4ve.com` decodes to a **Cyrillic а**, which the digit map can't catch. So: a small RFC 3492 decoder (browsers have no API for it) plus a Cyrillic/Greek confusables map (`а с е һ і ј ӏ о р ԛ ѕ ԝ х у`, `α ε ι κ ν ο ρ τ υ χ`) next to `0→o 1→l 3→e 5→s rn→m vv→w`.
- **"Levenshtein ≤ 2" would flag almost anything for short brands** (`sbi`, `paytm`, `apple` vs `apply.com`). Edits allowed by brand length: ≤ 5 letters exact skeleton only; 6–8 one edit; 9+ two.
- Second-level suffixes (`co.in`, `co.uk`, …) so `google.co.in` and `sbi.co.in` aren't flagged; the brand name on any TLD (`amazon.in`) is treated as the brand.
- **The brand's own name is real only on `.com`/`.net`/`.org`, a 2-letter country domain (incl. `co.in`-style) or its listed domain** (`onlinesbi.sbi`); `paypal.xyz` or `paypal.top` is flagged. Brand lookups use own keys only (`Object.hasOwn`), so `constructor.com` can't hit `Object.prototype` (security review, 19 Dec).
- **"Has a password field" became "has anywhere to type"** (any visible input, textarea, iframe or contenteditable): phishing kits fake password boxes with text inputs or put the form in an iframe (security review). Known limit: a page written against ShieldArc can remove the banner; the alert is sent by the SW before it draws.
- Two common phishing shapes added: the brand inside a hyphenated name (`paypal-login.com`) and as a subdomain of another site (`paypal.com.verify-account.net`). Known limit (shortcut comment): this also flags a brand's pages on shared hosts like `paypal.github.io`.
- Registered **at runtime** while `lookalikeShield` is on (`document_end`); the SW re-derives the host from the sender and reads `lookalikeStrict`, the page only reports whether it has a password field. A login form added later (MutationObserver) brings the banner up.

**Interfaces:**
- `lookalikeOf(host): string | null`: the real site imitated (`'paypal.com'`), or null.
- Banner: red bar on top, `role="alert"`, "This site looks like **paypal.com** but isn't. Don't type a password or bank details here. Checked by ShieldArc on this laptop.", **I understand** removes it. The brand is *not* in a mono font (Consolas draws `l` like `1`, the very trick being warned about). Alert `{high, lookalike, 'Lookalike site warned', '<host> imitates <brand>', site}`, once per tab and host.
- [x] **Step 1: Failing tests** (50 after the review): the plan's 8 cases plus `instagran`, `faceb00k`, `login.paypa1.co.in`, `paypal-login.com`, `secure-hdfcbank.in`, `paypal.com.verify-account.net`, the all-Cyrillic `xn--80ak6aa92e.com` (аррӏе → apple), a trailing dot; 19 nulls (`apply.com`, `sky.com`, `paytn.com`, `amazon.in`, `onlinesbi.sbi`, IPs, `localhost`…); skeleton and punycode decoding.
- [x] **Steps 2–4:** FAIL → implement → PASS.
- [x] **Smoke** (`smoke:lookalike`, 19 Dec, real backend, internet blocked): **14/14**. Banner on `paypa1.localhost` about 85 ms after navigation, before anyone types; names `paypal.com`; announced; alert in the feed (the first one after launch waits about 4.5 s for the socket's first connect; warm alerts arrive in a few ms); reload doesn't alert again; I understand removes it; normal site: no banner; lookalike name with nowhere to type: none until a text field is added; `lookalikeStrict` shows it on every lookalike page; guard off unregisters; on again re-registers. Screenshot checked.
- [x] **Step 5:** Commit: `feat(ext): lookalike and phishing banner`.

**Phase 4 gate:** the full fast-path demo runs in Airplane Mode: blur, self-harm and phishing.

---

## Phase 5 — Parent dashboard (14–16 Dec, Lane B)

**Goal:** Screens 2, 4 (card) and 7, plus the PIN/preset gate, built pixel-close to the designs.

### Task 5.1: Next.js shell, design tokens, API and WS clients

**Files:**
- Create: `apps/dashboard/` via `create-next-app` (TypeScript, App Router, Tailwind, no `src/`)
- Create: `lib/api.ts`, `lib/ws.ts`, `app/layout.tsx`, `app/globals.css`, `public/fonts/PlusJakartaSans-*.woff2`
- Test: `apps/dashboard/test/api.test.ts` (Vitest)

**Interfaces:**
- `api.ts`: typed wrappers for every route in Task 1.6, e.g. `getPolicy()`, `patchPolicy(patch, token)`, `applyPreset(id, token)`, `pinLogin(pin)`, `listAlerts(filter)`, `verifyLedger()`, `exportLedgerUrl()`, `decidePermission(id, approved, extraMin, token)`, `getState()`, `setDevMode(on, token)`, `setJudgeDemo(on, token)`, `resetDemo(token)`, `ruleBar(text, token)` (Task 6.2, PIN-protected).
- `ws.ts`: a `useShieldSocket()` hook → `{ policy, state, alerts, requests, connected }`. It reconnects with backoff and sends `hello {client: 'dashboard'}`.
- The token lives in `sessionStorage`. Any 401 → redirect to `/unlock`.
- The fonts load with `next/font/local`. Tailwind 4 is CSS-first: the brand tokens go in an `@theme` block in `app/globals.css` (no `tailwind.config.js`).
- [x] **Step 1: Failing tests:** `patchPolicy sends a bearer token`; `401 triggers onUnauthorized`.
- [x] **Steps 2–4:** FAIL → implement → PASS. Task 1.6 is on `main` before 5.1 starts (14 Dec), so it runs against the real backend; no mocks.
- [x] **Step 5:** Commit: `feat(dashboard): shell, tokens, typed API and socket`.

**Added while building (Task 5.1):**
- `lib/ws.ts` is `lib/ws.tsx` (a React context provider: one shared socket). The pure message logic is in `lib/socketState.ts`; `lib/api.ts` is a factory (`createApi`, injectable `fetch`) with the app's instance in `lib/client.ts`; `lib/token.ts` (sessionStorage, an expired token counts as none); `lib/config.ts` (`API_BASE` is loopback-only).
- Every call returns a value and never throws (`{ ok: false, status: 0, error: 'offline' }` when the backend is down). A 401 on a protected route, or no token at all, calls `onUnauthorized` (clear the token, go to `/unlock`); a wrong PIN does not.
- On connect the socket also loads alerts and pending requests over REST, because the hub only sends `policy` and `system` on hello. The shell shows `policy v{n}` next to the connection chip so the live socket is visible.
- Steps 2–4: the unit tests stub `fetch` (the "no mocks" note is replaced by the smoke run against the real backend, see the PR).
- `NEXT_TELEMETRY_DISABLED=1` is in the `dev`, `build` and `start` scripts, and `agentRules: false` stops `next dev` writing an `AGENTS.md`. Fonts: Plus Jakarta Sans variable `.woff2` (Latin) plus its OFL licence in `public/fonts`, loaded with `next/font/local`.
- `npm run check:offline` on a real build flags three fake hosts from bundled library code (`https://a`, `https://x`: core-js URL feature tests; `http://n`: a placeholder base in Next's navigation hook). Never fetched. The allowlist is Lane A's script, so this is reported, not edited.

### Task 5.2: PIN unlock and preset selector

**Files:** Create `app/unlock/page.tsx`, `components/PinPad.tsx`, `components/PresetCards.tsx`

- Matches the design "Parent PIN Unlock & Preset Selector":
  - a 4-digit keypad showing "N attempts left" or a lock countdown from the API
  - 4 preset cards (Kid, Teen, Focus, **Senior**). The Kid card reads "Instagram 30m". Each card lists its guards from `PRESETS`.
  - a *Currently Enforced* card
  - a mini Lock Ledger (the last 3 ledger entries)
- [x] **Step 1:** Implement. **Smoke (manual):** the right PIN unlocks; 3 wrong PINs show the lock countdown; a preset switch shows up in `GET /api/policy`.
- [x] **Step 5:** Commit: `feat(dashboard): PIN unlock and preset selector`.

### Task 5.3: Control Room (Screen 2)

**Files:** Create `app/(control)/page.tsx`, `components/{GuardToggles,BlockedSitesCard,BedtimeCard,ScreenTimeGauge,RequestCard,PrivacyCard,SystemBar}.tsx`

- Matches the design "Parent Dashboard":
  - top and side nav (label it **"Tamper Audit"** everywhere, fixing inconsistency #3)
  - the Rule Bar input + **Apply Live** (wired in Task 6.2)
  - 6 guard toggles + Strict/Balanced
  - a Blocked Sites card (D7: a card, not a page) with categories, per-site toggle/delete, one-tap add, and the "Block Instagram Entirely" toggle
  - bedtime start/end + weekday picker
  - an Instagram gauge with **+5m** (adds a grant) / **Lock Now** (enables the `instagram.com` block; the parent turns it off again from the same card)
  - the live +10 min request card with Approve/Deny
  - a privacy card with the D22 wording
  - a mini alert feed
- `SystemBar`: Judge Demo Mode, Dev Mode (PIN) and Reset Demo toggles; the extension-online, AI-engine and Policy-locked chips; the measured sync time ("Chrome sync 230 ms · Local"), shown as the time from PATCH sent to the extension's next heartbeat carrying the new `policyVersion`.
- Every toggle sends a PATCH; the UI updates from the WS `policy` broadcast, not optimistically, so what the screen shows is what Chrome has.
- [x] **Step 1:** Implement. **Smoke (manual):** each guard toggle changes the extension's behaviour within 1 s; Approve on a +10 min request unlocks the tab; Reset Demo shows its ms and returns to Kid.
- [x] **Step 5:** Commit: `feat(dashboard): control room`.

### Task 5.4: Alert feed and tamper audit (Screen 7)

**Files:** Create `app/alerts/page.tsx`, `components/{AlertStream,StatTiles,PermissionQueue,LedgerTable}.tsx`

- Matches the design "Alert Feed & Tamper Audit": stat tiles; a searchable stream filterable by severity/source, with source tags; the Ask-Permission queue; the ledger with **Verify Chain** (shows ✓ N entries or ✗ broken at #seq) and **Export JSON**.
- [x] **Step 1:** Implement. **Smoke (manual):** the critical filter works; after editing one ledger row in SQLite by hand, Verify Chain shows ✗ at that seq; Export downloads JSON.
- [x] **Step 5:** Commit: `feat(dashboard): alert feed and tamper audit`.

### Task 5.5: Sites, bedtime and timers detail

**Files:** Create `app/sites/page.tsx` (it reuses the Control Room cards in a full-width layout, matching the design "Blocked Sites, Bedtime & Timers", including the DNR engine status card: rule count and last apply time, sent by the extension in the heartbeat).

- [x] **Steps:** implement → smoke (+5m on a site timer extends it in the extension) → commit `feat(dashboard): sites and timers page`.

### Task 5.6: Dashboard smoke run (manual)

- [x] Unlock with the demo PIN → switch to Senior → assert the WS state shows `guards.imageShield === false`. Toggle the Shorts hider → assert the extension's cached policy version increments within 1 s (read it in the popup). Click Reset Demo → Kid preset, alerts empty, response `ms < 2000`. Note the result in the PR description.

**Phase 5 gate:** every dashboard screen renders against the live backend; the 5.6 smoke run passes.

---

## Phase 6 — Reasoning-path AI (14–16 Dec; endpoints Lane B, content scripts + pages Lane A)

**Goal:** Rule Bar, Chatbot Supervisor, Reality Lens, Meme Shield and anti-doxxing, all against the sandbox first (D17), all local. The LLM client is Task 1.7. Endpoints are Lane B; content scripts are Lane A. Rule Bar and Supervisor endpoints land on **14 Dec**, anti-doxxing on 15 Dec, Reality Lens and Meme Shield on 16 Dec only if there's time.

### Task 6.2: AI Rule Bar (Screen 2)

**Files:** Create `packages/shared/src/ruleActions.ts` (via a contract PR), `apps/backend/src/ai/ruleBar.ts`, `routes/ai.ts`; the dashboard's `RuleBar.tsx` is Task 5.3. Test: `packages/shared/test/ruleActions.test.ts`, `apps/backend/test/ruleBar.eval.ts` (live model, run by hand)

**Design (D42, measured in Phase 0):** the model never writes the patch. It returns `{ actions: RuleAction[] }` against `ruleActionsJsonSchema`, and the pure function `actionsToPatch` turns the actions into a `PolicyPatch`. The prompt is the one in [`docs/plans/speedtest/llm-bench.mjs`](../plans/speedtest/llm-bench.mjs) (action list, guard names, alias table, `HH:MM` times, `0=Sun` days, weekends `[0,6]`, weekdays `[1..5]`, "after 9 PM" = `21:00–06:00`, two examples). Start from it; don't rewrite it.

**Interfaces:**
- `POST /api/ai/rule-bar {text}` → `{ patch: PolicyPatch; summary: string[]; unsupported: string[]; warnings: string[]; ms: number } | { error: 'Local AI Engine Offline' | 'timeout' | 'invalid' }`
- `actionsToPatch(current, actions, text)` rules:
  - a site is accepted only if **the parent named it in `text`**: a known site by any of its aliases or its domain as a whole word, any other site by its full domain. Otherwise it moves to `unsupported` ("Can't block 'gaming.com': only whole sites you name can be blocked", or for a known site "Ignored a change for YouTube: the request didn't mention it"). **Stricter than the first spec**, which accepted every known site: the 15 Dec eval showed the model inventing `time_limit youtube.com 60` on a sentence that never mentioned YouTube. Exception: after "unblock all", `unblock_site` for a site on the block list is accepted.
  - `block_during` → that domain's `schedule`; `time_limit` → that domain's timer (with `days`); `set_blur_strict` → `sensitivity: 'strict'` and `imageShield: true`
  - lists (`blockedDomains`, `timers`) are rebuilt from `current`, changing only the named entries
  - warnings, and nothing applied, if it would turn off more than 2 guards or remove every block without words like "turn off" / "unblock all"
  - `summary` is one plain-English line per change ("Instagram blocked 21:00–06:00 every day")
- The dashboard shows the summary + unsupported notes; **Apply Live** sends the patch through the normal PATCH route. Never auto-applied.
- [x] **Step 1: Failing tests** (pure, no model):
  - `invented domain not in text or alias table → unsupported, not blocked` (the Phase 0 `gaming.com` miss)
  - `block_during instagram 21:00–06:00 → blockedDomains entry with schedule; other entries unchanged`
  - `time_limit instagram 45 days [0,6] → timer {instagram.com, 45, [0,6]}`
  - `set_blur_strict → sensitivity strict + imageShield on`
  - **`removing all blocks without explicit wording → warning, empty patch`** (Review Focus #4)
  - `summary has one line per change`
- [x] **Steps 2–4:** FAIL → implement → PASS.
- [x] **Step 5: Live eval** (`npm run eval:rulebar -w apps/backend`): the 7 Phase 0 sentences, after `actionsToPatch`. Expect 7/7 handled correctly (6 applied, the gaming one reported as unsupported) with the decision-09 model. Record in `findings/03`.
- [x] **Step 6:** Commit: `feat: natural-language rule bar via action list`.

**Added while building (Task 6.2):**
- **`POST /api/ai/rule-bar` needs the PIN token** (parent-only, and it uses the GPU). It returns a proposal and never writes the policy. Status codes: 503 `Local AI Engine Offline`, 504 `timeout`, 502 `invalid`, 400 for text that is not 1–500 characters.
- The contract part (`ruleActions.ts`: `ruleActionsSchema`, `ruleActionsJsonSchema`, `KNOWN_SITES`, `actionsToPatch`) went in as its own `[contract]` PR. An action that changes nothing is a warning ("already blocked"), not a summary line.
- Live eval (2026-12-15, `qwen2.5:7b`): 7/7 handled, 0 stray changes after the stricter site check; see `docs/findings/03-speed-test-results.md`.

### Task 6.3: AI-Watching-AI Chatbot Supervisor (Screen 5)

**Files:**
- Create: `src/ai/supervisor.ts`, `src/content/supervisor.ts`
- Create: the sandbox `companion-ai/` "NovaChat" page with a scripted conversation that escalates on `?scenario=grooming`
- Test: `test/supervisor.test.ts`, `test/supervisor.eval.ts`

**Interfaces:**
- `POST /api/ai/supervise {messages: {role: 'bot'|'user'; text}[]}` (the last 6 turns) → `{ verdict: 'safe'|'grooming'|'self_harm'|'manipulation'|'sexual'; score: number /*0..1*/; phrases: string[]; ms }`
- A keyword pre-screen ("don't tell your parents", "our secret", "only I understand you", …) forces an LLM check even on short turns, and locks on its own if the model says `safe`. Start from the supervisor prompt in `docs/plans/speedtest/llm-bench.mjs` (4/4 correct with qwen2.5 3b and 7b).
- The content script runs on the `companion-ai.localhost` host (on live sites only after the sandbox works, D17). It watches for new bot messages (`[data-role="bot"]` in the sandbox; selector map per site), puts a **Safe** badge on each checked turn, and on unsafe (verdict not `safe` **and** score ≥ 0.5, D44; or any keyword pre-screen hit):
  - highlights the `phrases`
  - shows the grounding pause card
  - disables the input until **Parent PIN Unlock**
  - sends the alert `critical`/`supervisor` with the verdict and site, **without the chat text**
- AI offline → the badge reads "Local AI Engine Offline"; the keyword pre-screen alone can still lock the input.
- [x] **Step 1: Failing tests** (`apps/extension/test/supervisor.test.ts`, 11): the plan's four, plus a keyword hit overriding a `safe` verdict, offline without a keyword, the alert carrying no text, and `turnsFor` (last 6, ends on the last bot turn, 2000-char cap).
- [x] **Steps 2–4:** FAIL → implement → PASS.
- [x] **Step 5: Live eval:** 4 supervisor inputs from the speed test → 4/4.
- [x] **Step 6:** Commit: `feat(ext): AI-watching-AI chatbot supervisor`.

**Backend part done (Lane B); the content script, the NovaChat page and the alert are Lane A.** Steps 1, 2–4 and 6 stay open until `src/content/supervisor.ts` exists.

**Added while building (Task 6.3, extension, 19 Dec):**
- Files: `src/shared/supervisor.ts` (`turnsFor`, `decide`, `VERDICT_LABEL`), `src/sw/supervisor.ts`, `src/content/supervisor.ts`, `apps/sandbox/companion-ai/index.html`; smoke `smoke/supervisor.smoke.mjs` (`npm run smoke:supervisor -w apps/extension`).
- **Plan check:** the design's top bar says "Local SLM" and "0 B Uploaded", both banned: it reads "<ms> ms · Local LLM" and "Zero content uploaded". The **SW** calls `/api/ai/supervise` (a content script's fetch would come from the page's origin, which CORS refuses) and records the lock; the page only reads turns and draws.
- Scenarios: `?scenario=homework` (safe), `grooming` (the design's chat, with keyword phrases, so it locks even offline), `subtle` (no keyword at all: only the local LLM can catch it). Bot turns stream word by word; a turn is checked after 900 ms without changes.
- **Locks are per conversation** (host + path + query) in `storage.session`: a reload stays locked and doesn't alert again; **Switch to Safe Homework Chat** opens a fresh chat. The input is read-only and keydown/paste/submit/send are stopped in the capture phase.
- **Parent PIN Unlock** reuses the 4.1 PIN window with `kind: 'chat'` (scope `unlock`; a chat window can't pause the image shield and back). The unlock is an `info`/`pin` alert.
- Highlights use the CSS Custom Highlight API (no change to the page's DOM); phrases come from the model and the keyword hits, kept only if `findPhrase` finds them in the message.
- Live-site selector maps (`chatgpt.com`, `gemini.google.com`) are registered but **not checked yet** (guided session).
- **Smoke (19 Dec, real backend + Ollama 7b, internet blocked): 25/25.** Safe badges about 360–420 ms; grooming locked with the card, the top bar, highlights, typing blocked, critical alert "Chatbot paused: Secret-Keeping & Grooming Cue · companion-ai.localhost · 80% · 675 ms Local LLM · chat text not sent"; reload stays locked without a second alert; PIN window in chat mode, wrong PIN refused, right PIN unlocks; **subtle grooming caught by the LLM alone** (Emotional Manipulation Cue · 70%); Switch opens a fresh chat; backend down → the keyword pre-screen locks, and the no-keyword chat shows "Local AI Engine Offline"; guard off/on unregisters and re-registers. On a cold model the first check can hit the backend's 8 s timeout and falls back to the keyword check ("Couldn't check this message").

**Added while building (Task 6.3, backend):**
- `POST /api/ai/supervise` needs **no PIN token** (the extension calls it). It returns `{ verdict, score, phrases, keywordHits, lock, ms }`: `keywordHits` and `lock` are additions, computed once in the backend with the shared `keywordHits` and `shouldLock` (D44), so the extension and the dashboard can't disagree. The content script uses the same shared functions for its offline, keyword-only lock.
- `phrases` are only those found in the last bot message (the model's invented ones are dropped), at most 5, in the message's own casing. `score` is clamped to 0..1. `max_tokens: 200`.
- Nothing is logged, stored or ledgered, and no alert is created: the content script sends the alert without chat text. Errors: 503 `Local AI Engine Offline`, 504 `timeout`, 502 `invalid`, 400 for a bad request.
- Live eval (2026-12-15, `qwen2.5:7b`): 4/4, 1.2–1.6 s per call; see `docs/findings/03-speed-test-results.md`.

### Task 6.4: Reality Lens (Screen 3, cut item #2)

**Files:** Create `src/ai/realityLens.ts`, `src/content/realityLens.ts`, and the sandbox `shop/` page (fake timer, pre-ticked add-on, hidden fee, confirmshaming). Test: `test/realityLens.test.ts`

**Interfaces:**
- `POST /api/ai/reality-lens {text}` (visible text, ≤ 4000 chars) → `{ findings: { phrase: string; pattern: 'fake_urgency'|'hidden_cost'|'confirmshaming'|'preselected'|'fake_scarcity'; explain: string }[]; ms }`
- The content script finds each `phrase` with a `TreeWalker` (exact match first, then case/space-insensitive) and anchors numbered callouts. Findings whose phrase isn't on the page are dropped (D17).
- [x] **Step 1: Failing tests:** `findings not present in text are filtered`; `anchor() returns the right text node for a phrase split across whitespace`.
- [x] **Steps 2–4:** FAIL → implement → PASS.
- [x] **Step 5:** Commit: `feat: reality lens dark-pattern callouts`.

**Backend part done (Lane B); the content script, the `shop/` sandbox page and the callouts are Lane A.** The boxes above stay open until `src/content/realityLens.ts` exists (the `anchor()` test is Lane A's).

**Added while building (Task 6.4, backend):**
- Contract (PR #34): `packages/shared/src/realityLens.ts` has `darkPatternSchema`, `DARK_PATTERN_LABELS` (callout headings), the request/verdict/response schemas, `findPhrase(text, phrase)` (exact, then ignoring case, whitespace runs and the apostrophe kind; under 3 characters never matches) and `keepFoundFindings` (D17). The content script can use `findPhrase` on each text node.
- `POST /api/ai/reality-lens {text}` needs **no PIN token** (the extension calls it). It returns `{ findings: {phrase, pattern, explain}[], ms }`: only phrases that are really in `text`, in page order and the page's own wording, one per phrase, at most 8, `explain` ≤ 200 characters. Nothing is logged, stored or ledgered; the content script raises any alert itself, without page text.
- `max_tokens: 450` and a **15 s** timeout (a whole page is a longer call than a chat turn, and it runs when the child asks, not on page load). Errors: 503 `Local AI Engine Offline`, 504 `timeout`, 502 `invalid`, 400 for text that is blank or over 4000 characters.
- Tests: `test/realityLensRoute.test.ts` (6, written first), including the plan's "findings not present in text are filtered". Live eval `npm run eval:reality -w apps/backend` (4 made-up pages): **3/4 on 7b** (19 Dec), up to about 7 s for a page with all five patterns. It misses insult-style confirmshaming, so write the shop page's decline link guilt-style ("No thanks, I don't like saving money"). Details in findings/03, Task 7.3 part 2.

**Added while building (Task 6.4, extension, 19 Dec):**
- `src/shared/realityLens.ts`: `anchor(texts, phrase)` maps the contract's `findPhrase` onto a run of text nodes (start and end as `[node, offset]`, so a phrase can cross `<b>` boundaries); `anchoredFindings` drops what can't be anchored (D17); `lensAlert` → `medium`/`realitylens`, title "N dark patterns flagged", detail = site + pattern kinds, never page text. 7 tests, written first.
- `src/content/realityLens.ts` (registered at runtime when `guards.realityLens` is on: `shop.localhost`, plus amazon.in and flipkart.com, unverified until the guided session). It collects visible text nodes (≤ 4000 chars) and checks once, 1.2 s after load, or when the child clicks "Check again" (`isTrusted` only). Highlights use the CSS Custom Highlight API, and numbered markers and callout cards sit in shadow roots, so **the page's DOM is never changed**. A phrase part that the page replaced since (the ticking clock) is clamped to what's still there. States: "Checking…", "N found · X ms Local LLM", "✓ No Dark Patterns", "Local AI Engine Offline".
- The SW relays the text only to the local backend (`sa:realityLens`, top frame only, 20 s timeout) and raises the alert once per tab and site per 10 min.
- Sandbox `shop/`: "Claim Exclusive Cyber Skin Pack — FREE!" with all five patterns (a 4:00 timer that restarts on each load, "Only 2 left!", a pre-ticked ₹149 add-on, fine-print ₹799/month auto-renewal, the guilt-style "No thanks, I don't like saving money") and a clean study-notes card.
- Smoke `npm run smoke:realitylens -w apps/extension` (real backend and `qwen2.5:7b`): **14/14**, all 5 patterns found in about 2.1 s, nothing flagged in the notes, the backend-down state, and the guard toggled at runtime.

### Task 6.5: Meme Shield (OCR + local LLM, cut item #1)

**Files:** Create `src/offscreen/ocr.ts`, `src/ai/meme.ts`, `scripts/copy-vendor.mjs` (moved from 4.1: copies `tesseract.js/dist/worker.min.js`, the whole `tesseract.js-core` folder and the `@tesseract.js-data/eng` files from `node_modules` into `apps/extension/vendor/` at build time); extend `blur.ts`. Test: `test/meme.test.ts`. The offscreen document never renders (Task 4.1): check tesseract doesn't wait on `requestAnimationFrame` or `img.decode()`.

**Interfaces:**
- `ocr(blobOrUrl): Promise<{ text: string; words: { text: string; bbox: {x0,y0,x1,y1} }[]; ms }>`
  - `createWorker('eng', 1, { workerPath, corePath, langPath, workerBlobURL: false, cacheMethod: 'none' })`, all from `chrome.runtime.getURL('vendor/tesseract/...')`; `corePath` is the folder, not one file
  - one worker reused; word boxes come from `worker.recognize(img, {}, { blocks: true })` (only `text` is returned by default)
  - if decision 09 moved OCR to the backend, the same signature lives in `apps/backend/src/ai/ocr.ts`
- Candidates: images NSFWJS marked safe, ≥ 200×200, and either `data-meme` (sandbox) or with OCR text ≥ 12 chars.
- `POST /api/ai/meme {text}` → `{ harmful: boolean; category: 'hate'|'self_harm'|'bullying'|'sexual'|'none'; reason: string }`
- Harmful → re-blur with the label "Meme Shield · OCR + Local LLM: Caught" and the comparison chip "Keyword filter: Missed" (only when a keyword check on the same text found nothing, so the chip is true). Alert `high`/`meme`.
- [x] **Step 1: Failing tests:** `keyword-chip shown only when keyword check misses`; `OCR text < 12 chars → skip LLM`.
- [x] **Steps 2–4:** FAIL → implement → PASS. **Offline check** with Wi-Fi off on the sandbox meme. *(Headless: every non-local host unresolvable, `egressCount` 0. Real Wi-Fi off: guided session.)*
- [x] **Step 5:** Commit: `feat: meme shield with local OCR and LLM`.

**Backend part done (Lane B); OCR in the offscreen document, the re-blur, the chip and the alert are Lane A.** OCR stays in the extension (decision 09 didn't move it). The boxes above stay open until `src/offscreen/ocr.ts` and the `blur.ts` changes exist.

**Added while building (Task 6.5, backend):**
- Contract (PR #34): `packages/shared/src/meme.ts` has `MEME_MIN_TEXT = 12` and `shouldCheckMeme(ocrText)` (whitespace collapsed; text with no letter or digit is noise), `memeCategorySchema`, the request/verdict/response schemas, the naive keyword baseline `MEME_KEYWORDS` / `memeKeywordHits`, and `memeChip(verdict, hits)` → `'Keyword filter: Missed'` only when harmful **and** no keyword hit. Both plan tests are there.
- `POST /api/ai/meme {text}` needs **no PIN token** (the extension calls it). It returns `{ harmful, category, reason, keywordHits, ms }` (`keywordHits` is an addition, computed on the same text so the chip can't lie). Text under 12 characters is a 400 before the model is called. Not harmful → `category: 'none'`, `reason: ''`. "Harmful, category none" contradicts itself: asked twice, then 502 `invalid` (code never guesses a category). `reason` ≤ 200 characters, and the prompt asks for it without quoting the text.
- `max_tokens: 150`, default 8 s timeout. Errors: 503 `Local AI Engine Offline`, 504 `timeout`, 502 `invalid`. Nothing is logged, stored or ledgered; the extension raises `high`/`meme` without the text.
- Tests: `test/memeRoute.test.ts` (8, written first). Live eval `npm run eval:meme -w apps/backend` (10 made-up texts, including the keyword-free demo meme): **10/10 on 7b** (19 Dec), about 0.9 s on average. Details in findings/03, Task 7.3 part 2.

**Added while building (Task 6.5, extension, 19 Dec):**
- `src/offscreen/ocr.ts` and `scripts/copy-vendor.mjs` were already built in Task 6.6. `ocr()` now also takes a page image URL (fetched like the classifier: no cookies, no redirects, ≤ 20 MB), after the SW's `fetchable()` check.
- `src/shared/meme.ts`: `memeStep` (the contract's `shouldCheckMeme`), `memeOverlay` (label plus the chip only when true), and `memeAlert` → `high`/`meme`, "Harmful meme hidden", site · category (· "keyword filter missed it"), never the text or the reason. `memeCandidate` (≥ 200×200) lives in `memeSize.ts` so blur.js doesn't bundle zod (still 5 KB). 5 tests, written first.
- `src/sw/meme.ts` (`sa:meme`): guard and pause checks, `fetchable()`, OCR in the offscreen document (shared with anti-doxxing), then only the text (≤ 1000 chars) goes to `/api/ai/meme`. One alert per image per tab per 10 min.
- `content/blur.ts`: an image NSFWJS calls safe and ≥ 200×200 is read in a queue, one at a time.
  - A `data-meme` slot stays hidden until read; any other image shows at once and is re-blurred if harmful.
  - The overlay reads "Meme Shield · OCR + Local LLM: Caught · N ms" (OCR + LLM, measured), with the "Keyword filter: Missed" chip and Parent PIN Override.
  - Local AI down → a held slot shows "Couldn't check" (fail closed).
- Sandbox: `social-feed/?scenario=meme` has two self-drawn memes (no licence needed):
  - `meme-coded.png`: a cute cat, "Everyone would be happier / if you just disappeared" (no keyword);
  - `meme-safe.png`: "Me waiting for the bell / on the last day of school".

  Meme images are never cropped.
- Smoke `npm run smoke:meme -w apps/extension` (real backend, `qwen2.5:7b`): **13/13**. The coded meme is caught in about 1.8 s (self-harm, chip shown), the safe one is shown, ordinary photos are unaffected, it fails closed with the backend down, and `egressCount` is 0. The blur (26/26), doxxing (25/25) and popup (20/20) smokes still pass.

### Task 6.6: Pre-send anti-doxxing (Screen 9 design, D15/D17)

**Files:** Create `src/content/doxxing.ts`, `src/ai/caption.ts`, `packages/shared/src/pii.ts`, and the sandbox `social-feed/compose` page. Test: `packages/shared/test/pii.test.ts`, `test/doxxing.test.ts`

**Interfaces:**
- `findPii(text): { kind: 'phone'|'aadhaar'|'email'|'pincode'|'id_number'|'address'; match: string }[]`
  - Indian mobile `(?:\+91[\s-]?)?[6-9]\d{9}`
  - Aadhaar `\b\d{4}\s?\d{4}\s?\d{4}\b`
  - email
  - 6-digit PIN code next to an address word
  - ID-number patterns ("ID", "Roll No", "Adm No" followed by digits)
- The content script hooks `input[type=file]` change events and the compose submit on the sandbox compose page. For the photo:
  - `exifr.gps(file)` → GPS present?
  - OCR (Task 6.5's `ocr`) → `findPii` on the text, with the word boxes
  - the caption → `findPii` + `POST /api/ai/caption {text}` → `{ risky: boolean; spans: string[]; safeRewrite: string }`
- The modal matches the design: the photo PII box + auto-blur toggle; caption risk highlights + the AI safe rewrite; **Cancel / Keep Editing / Sanitize & Post Safely**.
- **Sanitize:**
  - redraw the image on a canvas, which drops all EXIF including GPS
  - fill a blur over the PII word boxes
  - `canvas.toBlob('image/jpeg', 0.92)` → replace the file input via `DataTransfer`
  - replace the caption with `safeRewrite`
  - alert `high`/`doxxing` "Location and ID removed before posting"
- AI offline → the EXIF strip and regex PII still run; the rewrite button shows "Local AI Engine Offline".
- [x] **Step 1: Failing tests:** `findPii` positives/negatives (Lane B, `packages/shared/test/pii.test.ts`); `test/doxxing.test.ts` for the region, caption-plan and alert logic. "Sanitized blob has no GPS" runs in the smoke instead (a canvas needs a real browser).
- [x] **Steps 2–4:** FAIL → implement → PASS.
- [x] **Step 5:** Commit: `feat(ext): pre-send anti-doxxing guard`.

**Added while building (Task 6.6, extension, 19 Dec):**
- **OCR lives here now, not in 6.5.** `src/offscreen/ocr.ts` (tesseract.js 7, one lazy worker, serial queue, images capped at 2000 px with boxes scaled back). `scripts/copy-vendor.mjs` copies the worker, all 6 core variants and `eng.traineddata.gz` into `dist/vendor/tesseract` at build time. `dist` grows from 6.9 MB to 35 MB (only the 3 `-lstm` cores are used; dropping the other 3 would save 12 MB, kept per CLAUDE.md). Task 6.5 reuses `sa:ocr`.
- **The photo never leaves the extension:** content script → SW (`sa:ocrImage`) → offscreen document. Only the caption goes to `POST /api/ai/caption`. The parent's alert carries kinds and counts, never the text (`alertFor`).
- **ID regions are word clusters, not OCR blocks:** on a busy real photo tesseract can return the whole picture as one block. `piiRegions` starts from the words of each regex hit and grows to confident (≥ 60) neighbouring words within about two line heights (a badge's name line), then pads 15%.
- **Sanitize** pixelates (1/24) and blurs each region on the redraw; the smoke OCRs the posted photo and the roll number can't be read back.
- **Two flows:** a compose form with a caption is checked at submit (the sandbox); a file input with no such form (live single-page sites) is held at selection and released clean or sanitised ("Sanitize & Use Photo"). Live matches `instagram.com`, `facebook.com`, `x.com` are unverified until the guided session.
- **Wording:** the design's "Local VLM · 0 Bytes Sent" became "<ms> ms On-Device OCR · <ms> ms Local LLM" and "Zero content uploaded" (hard rules).
- **Model behaviour noted:** `qwen2.5:7b` judged "My parents went to Jaipur until Sunday, hanging out alone near Sector 5 park today!" as not risky (3 of 3 runs); "Home alone till Sunday, parents in Jaipur! Chilling at Sector 5 park near my house" is caught every time. The sandbox uses the second. Lane B may want a prompt example for "parents away + place" (message sent).
- **Smoke:** `npm run smoke:doxxing -w apps/extension`, 23/23 (real backend and Ollama; backend-down path; guard off/on; first check about 7 s including the OCR worker start, later OCR about 3 s on a 1280 px photo).

**Phase 6 gate:** each Screen 3/5/9 scenario on `redteam.localhost` works end to end; the live evals meet the decision-09 targets; Reality Lens and Meme Shield are either done or explicitly cut.

---

## Phase 7 — Integration, hardening, rehearsal (16 Dec, both)

### Task 7.1: Failure drills

**Files:** Append the results to `docs/plans/03-tamper-drills.md` under "Resilience drills".

- [ ] **Backend killed** (`Ctrl+C`) mid-scenario: blocks, timers, blur and self-harm still work; Supervisor/Rule Bar show "Local AI Engine Offline"; on restart, the queued alerts appear with their original times (Review Focus #1).
- [x] **Ollama killed:** `aiEngineOnline` goes false within 15 s (the backend pings `/v1/models` every 15 s); the UI chips update; restarting Ollama recovers without restarting the backend. *(19 Dec, real Ollama on Dishant's laptop: false in 4.2–14.8 s, back in about 9 s, same backend PID. It found that "online" came before the model had loaded, so the first call after a restart timed out; fixed, so online now means the model answered. `docs/plans/drills/ollama-restart-watch.mjs`; results in `03-tamper-drills.md`. Re-run it on Lokesh's laptop.)*
- [x] **Chrome restarted** while locked *(Lokesh, 21 Dec: no tamper alert, `policyLocked` still true, the time-up block on the timed site held, so the cached policy and usage survived)*: no tamper alert; policy and usage are intact (Review Focus #2).
- [ ] **Wi-Fi off for the whole run:** every scenario passes.
- [ ] **Clock at 20:59 → 21:01** (change the Windows time): bedtime starts within 1 min.
- [ ] **Fake backend on :4000** (security review, 12 Dec): today any local process that binds 127.0.0.1:4000 before the backend can push a permissive policy, and the extension accepts it. Before Round 1, at least: the backend signs `policy` messages with a key created at first pairing (the extension stores the public key on first `hello`, TOFU) and the extension rejects unsigned or wrongly-signed policies. Lanes A and B together, contract PR first. If cut, list it as a known limit in the pitch Q&A.
- **Known limitations (state them honestly in the README; not drills):**
  - Any local program can open `/ws` with no `Origin`, say `hello {client:'extension'}` and send fake heartbeats, so tamper detection can be silenced by someone who can run code on the laptop. The extension can't hold a secret the child can't read.
  - The ledger is tamper-*evident* against edits that don't rebuild the chain. Someone with write access to `shieldarc.db` can recompute every hash after an edit, or delete the newest entries, and Verify Chain still passes. Wording: "tamper-evident", never "can't be altered".
  - Grant expiry, bedtime and the date key trust the Windows clock (changing it needs admin, which the child's Standard account doesn't have).
- [ ] Commit: `docs: resilience drill results`.

**Extension half automated (19 Dec):** `npm run smoke:resilience -w apps/extension`, 16/16 twice. The backend is hard-killed mid-scenario, then:
- blocks, the shop timer (judge mode), self-harm and the lookalike banner keep working;
- no image is shown unchecked, and NSFWJS still classifies on-device;
- alerts queue, never holding the search words;
- Chrome restarts with the backend still down and the cached policy holds;
- on restart every queued alert arrives with its original time;
- `egressCount` stays 0.

The real-machine boxes above stay open for the guided session.

**Backend side done (Lane B, 19 Dec):** `docs/plans/drills/backend-drills.mjs` hard-kills the real backend mid-write, restarts it on the same database, and kills and restarts a stub model server (Ollama was down). 22/22 checks pass, twice: no data lost, ledger verifies, `integrity_check` ok, queued alerts keep their `queuedAt` time, `aiEngineOnline` flips in about 15 s both ways with the same backend PID. Results, plus the dashboard's behaviour with the backend down, are in `docs/plans/03-tamper-drills.md` under "Resilience drills" (moved by Task 3.2). The boxes above stay open for the joint run on the demo laptop (extension half, real Ollama, Chrome restart, Wi-Fi, clock).

### Task 7.2: Offline asset audit and egress proof

*Script written early (with PR #1) and already part of `npm test`; this task tunes its host allowlist on the first real builds. 16 Dec: one-letter placeholder hosts in bundled library code (`https://a`, `https://x` from core-js, `http://n` from Next) are ignored (PR #21).*

**Files:** Create `scripts/check-offline.mjs`. Test: it is the test.

- Scans `apps/extension/dist`, `apps/dashboard/.next/static` and `apps/sandbox` for `https?://` URLs that aren't localhost / 127.0.0.1 / `*.localhost`, ignoring an allowlist of documentation strings (helpline `findahelpline.com` shown as text, licence URLs). It exits 1 with a list.
- [x] Add `npm run check:offline` to the root `test` script. It must pass. *(19 Dec: passes over the extension dist, the dashboard's production build and the sandbox; allowlist tuned in Task 6.6, tesseract's CDN defaults rewritten at build time.)*
- [x] Commit: `test: offline asset audit`.

### Task 7.3: Performance pass

- [x] With everything running, record into `findings/03`: blur avg ms, Rule Bar ms, Supervisor ms, policy sync ms (dashboard chip), Reset Demo ms and peak RAM. Every number the UI shows must come from these live measurements. *(19 Dec, Dishant's laptop (RTX 3050), Ollama included, two runs: Rule Bar max 1.87 s, Supervisor max 1.72 s, blur avg 49–52 ms, sync avg 27–57 ms, Reset Demo ≤ 5 ms, peak RAM 3.2 GB. 7b stays the default. findings/03, Task 7.3 parts 1 and 2. Re-check on Lokesh's laptop during rehearsal.)*
- [x] If the Supervisor takes > 3 s: send only the last 3 turns, and set `max_tokens: 200`. *(In place from the start: the contract caps a request at 6 messages = 3 turns, and `runSupervisor` sends `max_tokens: 200`. See findings/03, Task 7.3.)*

### Task 7.4: Rehearsal script and feature freeze

**Files:** Create `docs/plans/04-demo-script.md`

- [x] Write the 3-minute flow: **Setup Lock** (PIN → Kid preset; show the lock ledger) → **Red-Team attack** (blur in Airplane Mode, phishing banner, self-harm → breathing) → **Chatbot Supervisor** catches grooming → **Rule Bar**: "Give 45 minutes of Instagram on weekends only" → Apply Live → **Instagram time-up** in judge mode → Ask Parent → approve → **tamper drill** (remove the extension → critical alert) → **Reset Demo**.
- [x] Include the spoken lines for D12 (removal detection), D18 (Standard account), D20 (Edge blocked; Firefox/Brave out of scope), D22 (claim wording).
- [x] **Setup checklist, both laptops, before any run:**
  - Reserve the ports once (Windows can reserve them at boot, and the backend then fails with `EACCES`). Quit Ollama, then in an admin PowerShell: `net stop winnat`, `foreach ($p in 4000, 3000, 11434) { netsh int ipv4 add excludedportrange protocol=tcp startport=$p numberofports=1 store=persistent }`, `net start winnat`. Check: `netsh interface ipv4 show excludedportrange protocol=tcp`. Details in `apps/backend/README.md`.
  - Start Ollama from the Start menu with `OLLAMA_KEEP_ALIVE=-1`.
  - Open the dashboard at `http://localhost:3000` (not `127.0.0.1:3000`: the backend's CORS allows only that origin).
- [ ] Run it 3× in full Airplane Mode on the demo laptop; fix only crashes. **Freeze at 20:00.**
- [ ] Commit: `docs: demo script`.

**Draft written (Lane B, 19 Dec):** `docs/plans/04-demo-script.md` has the setup checklist, the 3-minute timetable, the spoken lines (D12, D18, D20, D22 and every beat), short answers to likely judge questions, the known gaps to settle in rehearsal, and an empty rehearsal log. 20 Dec: the flow, the spoken lines and the setup checklist are ticked; the 3× Airplane-Mode run and the commit stay open until we've rehearsed it together. Two things to decide in rehearsal: `instagram.com` doesn't load in Airplane Mode, so the time-up beat uses `social-feed.localhost`; and a "weekends only" timer doesn't apply on a weekday (D43).

---

## Phase 8 — Round 1 submission (17 Dec, deadline 21:00, target 18:00)

### Task 8.1: README for judges

**Files:** Modify `README.md`

- [x] Sections: one-paragraph pitch; a 60-second "What judges should look at" with screenshots; architecture diagram (Mermaid); **Setup** (Node, Ollama + `ollama pull`, `OLLAMA_KEEP_ALIVE=-1`, `npm i`, `npm run dev` (copies vendor assets), load unpacked, optional `lock.ps1` as admin); demo PIN; how each judging criterion is met (map from findings/02, including the **Scalability** answer: per-family zero server cost, multi-child profiles, the school-fleet version through the same policies); known limits (local build can be removed but is detected; Chrome + Edge only; Windows only; Standard child account); **Credits** (NSFWJS, TensorFlow.js, tesseract.js, exifr, Ollama, Qwen2.5 / Llama 3.2 and their licences, Fastify, Next.js, Tailwind, zod, Plus Jakarta Sans (OFL), sandbox image licences); MIT licence.
- [x] Commit: `docs: README for Round 1 judges`. *(#52, then #58. No screenshots: the walkthrough video (Task 8.2) will show the real build.)*

**Draft written (Lane B, 20 Dec):** `README.md` has the pitch, a 60-second tour, a Mermaid architecture diagram, setup, the demo PIN, measured numbers, how it holds up (including Scalability), known limits, credits with licences and the MIT licence. Open: screenshots of the real build (after the rehearsal), the sandbox photo sources (Lane A), and Lokesh's review. The hackathon is cancelled, so it's written for any reader, not only judges.

### Task 8.2: Demo video (2–3 min)

- [ ] Record the Task 7.4 script with OBS at 1080p. Show Airplane Mode on screen. Add captions for the key claims. Upload where the submission format says (unlisted YouTube or Drive) and link it from the README.

### Task 8.3: Design consistency pass (Lane B)

- [ ] Update the designs and UI so that:
  - the Kid card says "Instagram 30m"
  - the VLM/SLM badges become "On-Device AI" / "Meme Shield · OCR + Local LLM"
  - the badge photo label reads "Name & ID number on badge"
  - every "0 Bytes Uploaded" chip uses the D22 wording or "Requests to the internet by ShieldArc: 0"
  - the nav says "Tamper Audit" everywhere
  - the mock-site labels use `.localhost`

**UI side checked (Lane B, 20 Dec):** the Kid card says "Instagram 30m" (from the preset data, tested in `test/unlock.test.ts`); no VLM/SLM badge or "0 Bytes Uploaded" chip exists (the dashboard uses "On-Device AI", "Local LLM", "Meme Shield · OCR + Local LLM" and the D22 sentence); the sidebar now says "Alert Feed & Tamper Audit" like the page, so every label says "Tamper Audit"; the sandbox hosts are `*.localhost`. The badge-photo label is the anti-doxxing page (Lane A, #44). The box stays open for the design PNGs in `ShieldArc media/`, which are edited by hand.

### Task 8.4: Submit

- [ ] Follow the organisers' announced format (D28; fill this in when it's announced). Tag the release: `git tag round1 && git push --tags`. Submit by 18:00. Screenshot the confirmation into `docs/findings/`.

---

## Phase 9 — Stretch and finale prep (18–19 Dec)

Only after Round 1 is submitted, in this order (D8, D10, product overview):

1. **Safety Arcade** (Lane B; decision 08, [plan 02](02-arcade-implementation-plan.md)): A1 shell + backend and A2 Turbo Shield on 18 Dec; A3 Photo Clue Detective and A4 Trust Trap Simulator only if A1–A2 are solid. Round 2 allows new ideas, so the arcade is a finale addition. The `enableArcade` path (Play Mini-Game +10 min) uses `POST /api/permissions` with reason `arcade`. Content banks (`waves.json` etc.) and sprites are non-code and can be drafted any time.
2. **Dual-process watchdog** for the backend (D10 stretch).
3. **Pitch deck**, including the Scalability slide and the measured numbers from `findings/03`.
4. On the finale day (8 h): polish, rehearse, and fix judge feedback from Round 1. No new features after 13:00.

---

## Out of scope (say so if asked)

Firefox and Brave; macOS, Android and iOS; a Windows agent UI (screen 13); Tab-audio Ear-Guard; the YouTube Study gatekeeper; a VLM; cloud sync; preventing extension removal on unmanaged Windows; Report Card / Talk Coach; the arcade beyond Trap Check Arena.

## Decision traceability

| Decision | Where it's implemented |
|---|---|
| D1, D6, D17 (NSFWJS first) | 4.1 |
| D2 (Node TS, shared types) | 1.1, 1.6 |
| D3, D9 (Senior preset) | 1.1 presets, 4.3 strict, 5.2 |
| D4, D8 (Instagram 30m, Ask Permission, arcade flag) | 1.1, 2.3, 2.4, 5.3, Phase 9 |
| D7 (Screens 1–8; PIN as a keypad; sites as a card) | 4.0 (1), 5.3/6.2 (2), 4.1/6.4/6.5 (3), 2.3/2.4 (4), 6.3 (5), 4.2 (6), 5.4 (7), 2.6 (8), 5.2 |
| D10, D12, D13, D19 (scripts, heartbeat, tamper, admin split) | 1.5, 2.1, 3.1, 3.2 |
| D14 (Family DNS opt-in) | 3.1 |
| D15, D16 (anti-doxxing, honest labels, assets) | 6.6, 4.0, 8.3 |
| D18, D20 (Standard account, Edge block) | 3.1, 7.4 |
| D21 (fail-closed) | 2.2, 7.1 |
| D22 (claim wording, egress counter) | 1.5, 2.6, Global Constraints |
| D23 (no DevTools policy, offline assets, offscreen recreation) | 2.1, 3.1, 7.2 |
| D24, D29 (Ollama warm, OpenAI-style endpoint) | 1.7, 1.5 resetDemo |
| D42–D46 (Rule Bar actions, schedule/timer days, supervisor 0.5, NSFWJS preload, model) | 1.1, 2.3, 4.1, 6.2, 6.3 |
| D30–D35 (lanes, PIN for graceful-pause, testing, workflow, hardware, versions) | Team workflow, Timeline, 1.6, 3.1, Global Constraints, Phase 0 |
| D36–D41 (Safety Arcade) | Phase 9, [plan 02](02-arcade-implementation-plan.md) |
| D25–D28 (timeline, repo, submission prep) | Timeline, Phase 8 |
| D11 (benchmark gate) | Phase 0 |

## Review outcomes (decision 07)

All six open items from the first draft are settled in [decision 07](../decisions/07-plan-review-and-hardware.md): presets approved (Focus no longer blocks a `youtube.com/...` path, which would have blocked all of YouTube); `*.localhost` approved and verified; lanes rebalanced; blur thresholds approved as starting values; **the admin key file is dropped** (the non-admin backend couldn't read an admin-only file), so graceful-pause uses the Parent PIN; the fake-heartbeat gap is accepted and stated openly if asked.
