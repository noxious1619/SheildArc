# Decisions

One file per settled decision (or per batch decided together): `NN-short-name.md` using the template below. Add a row to the log when you add one.

## Decision log

| # | Decision | Status | Date |
|---|---|---|---|
| [01](01-kickoff-decisions.md) | Kickoff: image AI runtime, Node.js backend, Senior preset, Instagram timer, MIT license | Accepted | 2026-12-09 |
| [02](02-ai-stack-and-scope.md) | Two-tier local AI, Screens 1–8 committed, Ask-Permission loop + arcade flag, Senior rule, headless Windows agent, benchmark gate | Accepted (numbers pending benchmark) | 2026-12-09 |
| [03](03-tamper-offline-and-labels.md) | Tamper detection over prevention, heartbeat rules, opt-in DNS, honest labels, offline OCR, NSFWJS first | Accepted (policies pending speed test) | 2026-12-09 |

The planning doc also proposes the things below. They become decisions once both of us confirm them:
- A localhost backend + SQLite + WebSocket, fully offline-capable
- A 4-branch sequential build (`feat/blockers-shield` → `feat/parent-dashboard` → `feat/safety-arcade` → `feat/demo-extras`)
- Chrome MV3 extension with an Offscreen Document; Windows-only companion agent; Chrome + Edge only
- Demos run against our own Red-Team / mock pages, not live sites

## Open questions

Settled: Q1–Q4 in [01](01-kickoff-decisions.md); Q1b, Q5, Q8, Q9 in [02](02-ai-stack-and-scope.md); Q10–Q13 in [03](03-tamper-offline-and-labels.md).

| # | Question | Options / notes |
|---|---|---|
| Q6 | Hackathon dates, rules, judging criteria; pre-event work allowed?; open source required? | **Still unanswered** (placeholders unfilled twice). Must be known before any runnable code is written. |
| Q7 | Rename GitHub repo `noxious1619/SheildArc` → `ShieldArc` | Agreed; waiting on the owner to rename it on GitHub, then `git remote set-url`. |
| Q14 | **Is the child's Windows account an admin?** | Everything (HKLM policies, killing Node, deleting files) assumes the kid is a **standard user**. An admin kid can undo all of it. Make it an explicit setup requirement and say it in the pitch. On the demo laptop, run as a standard user if possible. |
| Q15 | **Who can write HKLM, and how fast does Chrome notice?** | Dev Mode (dashboard → unblock `chrome://extensions`) means the backend writes HKLM, which needs admin. Either run the backend elevated, or Dev Mode = running `unlock.ps1` as admin by hand. Also measure how quickly Chrome applies a registry change without a restart. HKCU policies are not an option: a standard user can edit them. |
| Q16 | **Edge has no ShieldArc extension** | The registry lockdown covers Edge's Incognito/Guest/SafeSearch, but blur, blocks, the supervisor and so on only exist in Chrome. Options: (a) load the same extension in Edge too (verify its Offscreen API support); (b) Edge policy `URLBlocklist: *` so Edge is unusable and Chrome is the only way out. (b) is quicker. Other browsers (Firefox, Brave) are out of scope; say so honestly. |
| Q17 | **What does the extension do when the backend is down?** | It should keep enforcing the **last-known policy** from `chrome.storage` (fail closed), not fail open. Alerts are queued and sent when the backend is back. |
| Q18 | **Who watches the watcher?** | If the kid kills the Node backend, nothing raises an alert, and the dashboard sits on the same laptop anyway. For the demo that's acceptable. For the pitch: production relays alert *metadata only* (never content) to the parent's phone. That's a deliberate exception to "0 bytes" and should be phrased carefully. |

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
