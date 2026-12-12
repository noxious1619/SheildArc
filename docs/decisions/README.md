# Decisions

One file per settled decision (or per batch decided together): `NN-short-name.md` using the template below. Add a row to the log when you add one.

## Decision log

| # | Decision | Status | Date |
|---|---|---|---|
| [01](01-kickoff-decisions.md) | Kickoff: image AI runtime, Node.js backend, Senior preset, Instagram timer, MIT license | Accepted | 2026-12-09 |
| [02](02-ai-stack-and-scope.md) | Two-tier local AI, Screens 1–8 committed, Ask-Permission loop + arcade flag, Senior rule, headless Windows agent, benchmark gate | Accepted (numbers pending benchmark) | 2026-12-09 |
| [03](03-tamper-offline-and-labels.md) | Tamper detection over prevention, heartbeat rules, opt-in DNS, honest labels, offline OCR, NSFWJS first | Accepted (policies pending speed test) | 2026-12-09 |
| [04](04-windows-account-edge-failclosed.md) | Standard child account, backend never admin, Dev Mode = pause alerts only, Edge blocked, fail-closed extension, claim wording, Ollama kept warm | Accepted | 2026-12-10 |
| [05](05-hackathon-timeline-and-repo.md) | AI Vibeathon 1.0: Round 1 online 17 Dec, Round 2 offline Delhi 19 Dec; pre-event code allowed; repo stays public as SheildArc | Accepted | 2026-12-10 |
| [06](06-submission-prep-and-llm-endpoint.md) | Prepare repo + README (with credits) + demo video for Round 1; keep Ollama via the OpenAI-style endpoint, llama-server only if ≥ 30 % faster | Accepted | 2026-12-10 |
| [07](07-plan-review-and-hardware.md) | Plan review: lanes on the API boundary, PIN instead of admin key, tests only for pure logic, one agent per phase, demo laptop roles, verified library versions | Accepted | 2026-12-11 |
| [08](08-safety-arcade-games.md) | Safety Arcade: 3-game lineup (Turbo Shield, Photo Clue Detective, Trust Trap Simulator), Easy Mode (8–12) only, offline assets, feature-flagged bonus | Accepted | 2026-12-12 |
| [09](09-speed-test-and-rule-bar-design.md) | Speed test outcomes: Rule Bar returns actions not patches, schedule/timer days in the contract, Supervisor threshold 0.5, NSFWJS preload, qwen2.5:7b (provisional) | Accepted (D46 provisional) | 2026-12-12 |

The planning doc also proposes the things below. They become decisions once both of us confirm them:
- A localhost backend + SQLite + WebSocket, fully offline-capable
- A 4-branch sequential build (`feat/blockers-shield` → `feat/parent-dashboard` → `feat/safety-arcade` → `feat/demo-extras`)
- Chrome MV3 extension with an Offscreen Document; Windows-only companion agent; Chrome + Edge only
- Demos run against our own Red-Team / mock pages, not live sites

## Open questions

None open. Settled: Q1–Q4 in [01](01-kickoff-decisions.md); Q1b, Q5, Q8, Q9 in [02](02-ai-stack-and-scope.md); Q10–Q13 in [03](03-tamper-offline-and-labels.md); Q14–Q18 in [04](04-windows-account-edge-failclosed.md); Q6, Q7 in [05](05-hackathon-timeline-and-repo.md); Q19, Q20 in [06](06-submission-prep-and-llm-endpoint.md).

Waiting on others, not on us: the organisers' Round 1 submission format, and the speed-test numbers.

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
