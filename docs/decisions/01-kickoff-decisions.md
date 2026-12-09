# 01 — Kickoff Decisions

- **Date:** 2026-12-09
- **Deciders:** Lokesh, Dishant
- **Status:** Accepted. D1's open part is resolved by [02](02-ai-stack-and-scope.md)

## D1 — Image safety runs on a tiny local classifier, not an LLM/VLM

**Context:** Pre-paint blur has to check many images per page (a feed can have 15+). A vision LLM on a laptop takes seconds per image and several GB of RAM.

**Decision:** Use NSFWJS / MobileNetV2-class ONNX (~3–12 MB) in the MV3 Offscreen Document. If WASM gets stuck under MV3 limits, fall back to a local ONNX endpoint on the backend. Images never go through Ollama.

**Text checks (self-harm, scam):** start with fast local keyword/regex rules. A small Ollama text model (`qwen2.5:0.5b` / `llama3.2:1b`) is allowed only as a second check after a rule fires, and only if it answers in **< 1.5 s on the demo laptop**. Otherwise rules + a tiny classifier only. *(Model choice superseded by D6 in [02](02-ai-stack-and-scope.md): `qwen2.5:1.5b` first, `0.5b` dropped.)*

**Open:** this doesn't yet say how the other AI features work: Meme Shield, AI Chatbot Supervisor, Reality Lens, NL Rule Bar, Anti-Doxxing photo check. See [Q1b](README.md#open-questions).

## D2 — Backend is Node.js (TypeScript)

**Decision:** Node.js + TypeScript for the backend. The extension, dashboard (Next.js) and backend share one language and types (`PolicyConfig`, WebSocket messages).

**Revisit if:** we need Python-only ML (NudeNet, PyTorch) on the backend.

## D3 — Keep the Senior preset, as a preset only

**Decision:** Senior is one more policy JSON in the preset switcher. No dedicated screens.

**Consequence:** on stage, Senior only shows features that already exist (e.g. the lookalike/phishing banner from branch 1). Don't add new Senior-only features.

## D4 — Kid Mode Instagram: 30-min timer + separate hard-block toggle

**Decision:** Kid Mode defaults to a 30-minute Instagram timer. A separate **Block Instagram Entirely** toggle sits next to it for an instant hard block.

**Judge Demo Mode:** scales timers down (30 min → 15–30 s) so time-up happens live on stage. This is separate from **Dev Mode** (the PIN-gated escape hatch for `chrome://extensions`) and from **Reset Demo** (restores the seed state).

**Consequence:** the Kid preset card in the PIN/Preset design says "Instagram Blocked" and must change to "Instagram 30m".

## D5 — License and naming

- MIT License, © 2026 Lokesh Maheshwari and Dishant Pandey.
- Product name is **ShieldArc** everywhere. The `SheildArc` spelling has been fixed in the README; the repo/folder name is still to do (see README Q7).

## Consequences / follow-ups

- Updated design: Kid preset chip → "Instagram 30m" (Dishant).
- Benchmark spike on the demo laptop: NSFWJS/ONNX per-image ms + Ollama 0.5B/1B text latency. This settles D1's fallback paths and Q1b.
