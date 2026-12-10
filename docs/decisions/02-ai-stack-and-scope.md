# 02 — AI Stack, Committed Scope, Windows Agent

- **Date:** 2026-12-09
- **Deciders:** Lokesh, Dishant
- **Status:** Accepted. Latency/RAM numbers are targets until the [benchmark spike](#d11--benchmark-gate) confirms them
- **Resolves:** Q1b, Q5, Q8, Q9 from [README](README.md#open-questions); completes D1 in [01](01-kickoff-decisions.md)

## D6 — Two-tier local AI, no heavy VLM

| Tier | Runs where | Used for | Target |
|---|---|---|---|
| **Fast path** | In Chrome (Offscreen Document) | Pre-paint image blur (NSFWJS / MobileNetV2) | < 100 ms/image, ~150 MB |
| **Reasoning path** | Ollama, text-only, called **through the Node backend** | NL Rule Bar (2), Reality Lens (3), Meme Shield (3), Chatbot Supervisor (5), anti-doxxing caption check (9) | 1–3 s per event, ~1–1.5 GB |

- Model to benchmark: `qwen2.5:1.5b` first; `llama3.2:1b` as the faster fallback; `qwen2.5:3b` if RAM allows. `0.5b` is out because it tends to break JSON.
- **Meme Shield** = OCR (tesseract.js or similar) → the same text model. No VLM.
- **Anti-doxxing photo check** = EXIF GPS detection + OCR PII (printed IDs, phone numbers, addresses, plates). A tiny VLM (e.g. moondream) is considered only if the benchmark shows lots of spare RAM.
- The extension never calls Ollama directly. The backend owns it.

## D7 — Committed scope is the doc's Screens 1–8

1 Red-Team Sandbox · 2 Control Room + AI Rule Bar · 3 Pre-Paint Blur / Meme Shield / Reality Lens · 4 Site Block / Bedtime / Ask Permission · 5 AI Chatbot Supervisor · 6 Self-Harm Breathing · 7 Alert Feed + Tamper Log · 8 Extension Popup + X-Ray HUD

- PIN = a minimal 4-digit keypad gate/modal, not a full designed screen.
- Blocked Sites = a card inside the Control Room, not its own page.

## D8 — Instagram timer runs on Ask Permission; arcade behind a flag

- Core loop: Kid Mode Instagram 30m (15–30 s in Judge Demo Mode). At time-up: **Ask Parent for +10m** → parent approves in the Control Room → the tab unlocks.
- The "Play Mini-Game" button is hidden behind `ENABLE_ARCADE = false`.
- **Trap Check Arena is stretch item #1**, started once Screens 1–8 are green.

## D9 — Senior preset toggles only built features

Lookalike/scam banner **strict ON** · Reality Lens **auto-ON** · Anti-Doxxing **ON** · Image blur **OFF** · Instagram timer **OFF**.

## D10 — Windows agent: headless scripts + heartbeat; watchdog is stretch

- **Branch 1:** `lock.ps1` / `unlock.ps1` write the Chrome **and** Edge registry policies (+ Cloudflare Family DNS `1.1.1.3`, see Q12). There's also a 15 s heartbeat to the backend, and a missed heartbeat → "Agent Offline / Tamper" alert.
- **Stretch:** the self-restarting dual-process watchdog.
- No agent UI (screen #13 stays out).

## Modes (clarifies D4)

| Mode | Does |
|---|---|
| Judge Demo Mode | Shrinks timers only |
| Dev Mode | PIN-gated escape hatch (keeps `chrome://extensions` reachable) + debug shortcuts |
| Reset Demo | Clears alerts, resets timer usage, restores the seed policy, in < 2 s |

## D11 — Benchmark gate

Before writing the Branch 1 implementation plan, measure these on the 16 GB demo laptop **with Chrome + Next.js + Node running** *(now both laptops, see D34 in [07](07-plan-review-and-hardware.md))*:

1. Blur-model ms/image on a 15-image page, plus its RAM
2. `qwen2.5:1.5b` vs `llama3.2:1b`: warm latency (< 3 s), RAM, and **valid-JSON rate on 5 Rule Bar sentences**
3. OCR + LLM latency on one meme image
4. Peak total RAM in Task Manager (< ~13.5 GB)
5. Whether a locally loaded (unpacked/self-hosted) extension can be force-installed or protected from removal on an **unmanaged** Windows machine (see Q10)

## Design follow-ups (Dishant)

- Kid preset card: "Instagram Blocked" → "Instagram 30m"
- Relabel "Local VLM" / "Local SLM" badges to match what actually runs (e.g. "Local OCR + LLM", "Local LLM"). The Meme card's "VLM Shield: Caught" becomes "AI Shield: Caught".
- Anti-doxxing photo label "School ID Badge" → something OCR can really find (e.g. "Name & ID number on badge").
