# Decisions

One file per settled decision (or per batch decided together): `NN-short-name.md` using the template below. Add a row to the log when you add one.

## Decision log

| # | Decision | Status | Date |
|---|---|---|---|
| [01](01-kickoff-decisions.md) | Kickoff: image AI runtime, Node.js backend, Senior preset, Instagram timer, MIT license | Accepted | 2026-12-09 |
| [02](02-ai-stack-and-scope.md) | Two-tier local AI, Screens 1–8 committed, Ask-Permission loop + arcade flag, Senior rule, headless Windows agent, benchmark gate | Accepted (numbers pending benchmark) | 2026-12-09 |

The planning doc also proposes the things below. They become decisions once both of us confirm them:
- A localhost backend + SQLite + WebSocket, fully offline-capable
- A 4-branch sequential build (`feat/blockers-shield` → `feat/parent-dashboard` → `feat/safety-arcade` → `feat/demo-extras`)
- Chrome MV3 extension with an Offscreen Document; Windows-only companion agent; Chrome + Edge only
- Demos run against our own Red-Team / mock pages, not live sites

## Open questions

Settled: Q1–Q4 in [01](01-kickoff-decisions.md); Q1b, Q5, Q8, Q9 in [02](02-ai-stack-and-scope.md).

| # | Question | Options / notes |
|---|---|---|
| Q6 | Hackathon dates, rules, judging criteria; pre-event work allowed?; open source required? | **Still unanswered** (placeholders unfilled twice). Must be known before any runnable code is written. |
| Q7 | Rename GitHub repo `noxious1619/SheildArc` → `ShieldArc` | Agreed; waiting on the owner to rename it on GitHub, then `git remote set-url`. |
| Q10 | Can the extension be protected from removal on an unmanaged Windows laptop? | I believe Chrome only honours force-install for Web Store extensions on Windows machines that aren't domain-joined/managed. An unpacked extension may not be lockable, so a kid could just remove it. Verify in the spike. Fallbacks: the heartbeat-missing → tamper alert (detect, don't prevent), or a policy that blocks access to `chrome://extensions`. |
| Q11 | What heartbeats, and how do we avoid false tamper alerts? | `lock.ps1` is a one-shot script, so a heartbeat needs a long-running process (loop or Scheduled Task). The extension needs its own heartbeat too (it's the thing a kid would disable). `unlock.ps1` / normal shutdown must send a "graceful stop" so a closed laptop doesn't raise a tamper alert. |
| Q12 | Run the `1.1.1.3` DNS change on the demo laptop? | The original plan said *keep it as code, not a live stage step*: it can break venue Wi-Fi captive portals, and Chrome's secure-DNS setting can bypass it. Proposal: include it in `lock.ps1` behind a `-Dns` switch, off by default for the demo. |
| Q13 | Senior "Anti-Doxxing ON": same guard, or new behaviour? | One answer describes it as "blocks typing sensitive info into untrusted forms" (OTP/KYC), which is a different feature from the designed pre-send post/upload check. Proposal: same pre-send guard, no new form-field logic, otherwise it breaks D9's "only built features" rule. |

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
