# 07 — Plan review, lanes, hardware, verified versions

- **Date:** 2026-12-11
- **Deciders:** Lokesh, Dishant
- **Status:** Accepted
- **Resolves:** the six open items in the first draft of [implementation/01](../implementation/01-implementation-plan.md), plus Dishant's audit

## Context
Dishant's audit of the implementation plan found four structural problems: unbalanced lanes, the admin key permission bug, late AI work, and too much test-first work. Both laptops' specs are now known. Library versions were checked on 2026-12-10.

## Decision

**D30: Lanes split along the HTTP/WebSocket boundary.**
- **Lane A, Lokesh (Browser & OS):** extension (Phases 2, 4 and the Phase 6 content scripts), blur, Windows scripts and drills.
- **Lane B, Dishant (Backend, Local AI & Web):** backend (Phase 1), LLM client and AI endpoints, dashboard (Phase 5), Red-Team sandbox.
- The shared contract (Task 1.1) is done together on 11 Dec morning. If Lane B falls behind, the sandbox moves to Lane A.

**D31: No admin key file.** The backend runs non-admin (D19), so it couldn't read an admin-only key. `POST /api/system/graceful-pause` is protected by the Parent PIN, like every other change; `unlock.ps1` asks for the PIN.

**D32: Tests first only for pure logic** where a bug ruins the demo: ledger chain, bedtime/date math, preset and patch validation, Rule Bar sanitizing, tamper rules, DNR rule building, blur decision, self-harm matching, lookalike scoring, PII regexes, plus backend API auth and the < 1 s broadcast. React screens, extension DOM behaviour and PowerShell get manual smoke checklists. No Playwright suite.

**D33: One fresh session or agent per phase** (or per 2–3-task slice), given the plan's Global Constraints, Shared interfaces and its own phase. Review the diff and run the smoke check before merging. Not one giant session; not one agent per tiny task.

**D34: Hardware roles.**

| Laptop | Specs | Role |
|---|---|---|
| Lokesh | Core Ultra 9 275HX, 64 GB RAM, RTX 5070 Ti 12 GB, Win 11 Home | **Primary demo laptop**; Phase 3 Windows drills |
| Dishant | i5-12450HX, 16 GB RAM, RTX 3050 6 GB, Win 11 Home | **Backup demo laptop**, identical setup; "typical family laptop" numbers |

- Phase 0 runs on both. The model is the largest one that meets the targets on **both** laptops (candidates: qwen2.5 1.5b, 3b, 7b; llama3.2:1b).
- Also measure the winner on the 5070 Ti with the GPU disabled, for an honest "no gaming GPU" number in the pitch.
- Lokesh's laptop is dev and demo machine: apply `lock.ps1` only for drills and rehearsal, then unlock (D19).

**D35: Versions verified on 2026-12-10.**
- Lokesh's laptop: Node 24.18 (`node:sqlite` works, SQLite 3.53.1), Chrome 158, Git 2.54, Python 3.11, NVIDIA driver 616.92 + CUDA 13.0, WSL2 and Docker present (not needed), **Ollama not installed yet**.
- Use **Node 24 LTS on both laptops**.
- zod 4.6: `z.toJSONSchema()` works; it adds a `$schema` key, which the LLM client strips.
- tesseract.js 7.0: the core folder has **6** `*.wasm.js` variants (relaxed-SIMD added), not 4. Copy the whole folder. Word boxes need `recognize(img, {}, { blocks: true })`. English data comes from the npm package `@tesseract.js-data/eng`, so nothing is downloaded by hand.
- NSFWJS 4.4 bundles its models in the package: `nsfwjs.load('MobileNetV2')` works offline.
- The extension needs `'wasm-unsafe-eval'` in its page CSP for tesseract.
- Next.js 16 + Tailwind 4 (tokens in an `@theme` block, no config file); Fastify 5 + `@fastify/websocket` 11.
- `*.localhost` resolves in Chrome 158 without a hosts-file edit (tested). Re-check with Wi-Fi off in Phase 0.
- PowerShell scripts run as `powershell -ExecutionPolicy Bypass -File …`.

**Approved as proposed:** the Teen and Focus presets (corrected: Focus no longer lists `youtube.com/shorts`, because domain-level blocking would have blocked all of YouTube); `*.localhost` sandbox hosts; the starting blur thresholds; accepting the fake-heartbeat gap.

**Timeline:** Phase 0 moves to 11 Dec morning. The LLM client moves into Phase 1 (Task 1.7). The Rule Bar and Supervisor endpoints land 13 Dec. Phase 3 moves to 14 Dec.

## Consequences
- The speed-test results become **decision 08** (not 07 as the first draft said) and `findings/03-speed-test-results.md`.
- Dishant's laptop needs the same versions checked before Phase 0.
