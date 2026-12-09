# Decisions

One file per settled decision (or per batch decided together): `NN-short-name.md` using the template below. Add a row to the log when you add one.

## Decision log

| # | Decision | Status | Date |
|---|---|---|---|
| [01](01-kickoff-decisions.md) | Kickoff: image AI runtime, Node.js backend, Senior preset, Instagram timer, MIT license | Accepted (D1 partly open) | 2026-12-09 |

The planning doc also proposes the things below. They become decisions once both of us confirm them:
- A localhost backend + SQLite + WebSocket, fully offline-capable
- A 4-branch sequential build (`feat/blockers-shield` → `feat/parent-dashboard` → `feat/safety-arcade` → `feat/demo-extras`)
- Chrome MV3 extension with an Offscreen Document; Windows-only companion agent; Chrome + Edge only
- Demos run against our own Red-Team / mock pages, not live sites

## Open questions

| # | Question | Options / notes |
|---|---|---|
Q1 (image AI), Q2 (backend), Q3 (Senior) and Q4 (Instagram) are settled in [01](01-kickoff-decisions.md).

| # | Question | Options / notes |
|---|---|---|
| Q1b | **How do the non-image AI features work?** Meme Shield (screen 3), Reality Lens (3), AI Chatbot Supervisor (5), NL Rule Bar (2), Anti-Doxxing photo (9) | D1 only covers NSFW images and self-harm/scam text. These features each handle **one item per event** (one message, one rule, one page, one upload), not a whole feed, so 1–3 s from a small local Ollama model is acceptable. Meme Shield could be OCR (e.g. tesseract.js) + the same text model, with no VLM. The Anti-Doxxing photo check is the only one that really needs vision. If the spike says "too slow", these get cut or faked on the Red-Team page; decide which before building. |
| Q5 | **Which 8 screens are committed?** | The pasted answer's list (Dashboard, Alerts, Controls/Blockers, Crisis, **PIN Lock**, Popup, Time-Up, Sandbox) is not the doc's Screens 1–8. It drops **Blur/Meme/Reality Lens (#3)** and **AI Chatbot Supervisor (#5)**, the two biggest "2026 AI" moments, and adds PIN Lock (#16) and the Blocked Sites page. Proposal: doc's 1–8, with the PIN gate as a minimal keypad (it's needed anyway) and Blocked Sites folded into the Control Room. |
| Q6 | Hackathon dates, rules, judging criteria; pre-event work allowed?; open source required? | Still unanswered (placeholders weren't filled in). Decides whether we may write code before kickoff and whether the GitHub repo can go public. |
| Q7 | Rename GitHub repo `noxious1619/SheildArc` → `ShieldArc`? | Owner's call. GitHub redirects the old URL; update the local remote afterwards. |
| Q8 | Is the Windows companion agent in scope? | Branch 1 builds it, but its screen (#13) is outside 1–8. Proposal: the registry lockdown script (1–2 h, gives the Edge demo beat) is in; the 2-process watchdog (4–6 h) is stretch. The tamper log still gets entries from extension heartbeats and PIN events. |
| Q9 | Play-to-Earn without a game? | The 30-min timer (D4) is justified by Play-to-Earn, but the mini-game (#10) is outside 1–8. Either add **one** game (Trap Check Arena) as the first stretch item, or the "Play Mini-Game (+10m)" button is hidden and +10m comes only from Ask Permission. |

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
