# Decisions

One file per settled decision (or per batch decided together): `NN-short-name.md` using the template below. Add a row to the log when you add one.

## Decision log

| # | Decision | Status | Date |
|---|---|---|---|
| [01](01-kickoff-decisions.md) | Kickoff: image AI runtime, Node.js backend, Senior preset, Instagram timer, MIT license | Accepted | 2026-12-09 |
| [02](02-ai-stack-and-scope.md) | Two-tier local AI, Screens 1–8 committed, Ask-Permission loop + arcade flag, Senior rule, headless Windows agent, benchmark gate | Accepted (numbers pending benchmark) | 2026-12-09 |
| [03](03-tamper-offline-and-labels.md) | Tamper detection over prevention, heartbeat rules, opt-in DNS, honest labels, offline OCR, NSFWJS first | Accepted (policies pending speed test) | 2026-12-09 |
| [04](04-windows-account-edge-failclosed.md) | Standard child account, backend never admin, Dev Mode = pause alerts only, Edge blocked, fail-closed extension, claim wording, Ollama kept warm | Accepted | 2026-12-10 |
| [05](05-hackathon-timeline-and-repo.md) | AI Vibeathon 1.0: Round 1 online 17 Dec, Round 2 offline Delhi 19 Dec; pre-event code allowed; repo stays public as SheildArc | Accepted (judging criteria unread) | 2026-12-10 |

The planning doc also proposes the things below. They become decisions once both of us confirm them:
- A localhost backend + SQLite + WebSocket, fully offline-capable
- A 4-branch sequential build (`feat/blockers-shield` → `feat/parent-dashboard` → `feat/safety-arcade` → `feat/demo-extras`)
- Chrome MV3 extension with an Offscreen Document; Windows-only companion agent; Chrome + Edge only
- Demos run against our own Red-Team / mock pages, not live sites

## Open questions

Settled: Q1–Q4 in [01](01-kickoff-decisions.md); Q1b, Q5, Q8, Q9 in [02](02-ai-stack-and-scope.md); Q10–Q13 in [03](03-tamper-offline-and-labels.md); Q14–Q18 in [04](04-windows-account-edge-failclosed.md); Q6, Q7 in [05](05-hackathon-timeline-and-repo.md).

| # | Question | Options / notes |
|---|---|---|
| Q19 | Round 1 submission format (video? repo link? deck?) | Judging criteria are now known ([findings/02](../findings/02-hackathon-rules.md)). The organisers will announce the submission format "separately". Until then, prepare a repo link, README and a 2–3 min demo video. |
| Q20 | Ollama vs llama.cpp `llama-server` | Proposed: keep Ollama, call it through the OpenAI-style `/v1/chat/completions` so switching is a URL change. Switch only if speed test 2b shows ≥ 30 % faster. |

## Template

```markdown
# NN — <Decision title>

- **Date:** YYYY-MM-DD
- **Deciders:** Lokesh, Dishant
- **Status:** Proposed | Accepted | Superseded by NN

## Context
What problem or question forced this choice?

## Decision
What we chose, in one or two sentences.

## Options considered
- Option A: pros / cons
- Option B: pros / cons

## Consequences
What this makes easier, what it makes harder, and what we must now do.
```
