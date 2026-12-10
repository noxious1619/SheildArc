# 05 — Hackathon timeline and repo

- **Date:** 2026-12-10
- **Deciders:** Lokesh, Dishant
- **Status:** Accepted

## Context
Q6 (hackathon rules) and Q7 (repo rename and visibility) were the last open questions. Without Q6 we didn't know when code could start.

## Decision

**D25: The event is AI Vibeathon 1.0 (Echo Engineers, on Unstop). It's an open-innovation AI hackathon in two rounds.**

| Round | When (IST) | What |
|---|---|---|
| 1. Online evaluation | 17 Dec 2026, 00:00–21:00 | Submit a working project online to qualify |
| 2. Offline grand finale, Delhi | 19 Dec 2026, 09:00–17:00 | 8 hours to refine and finish, then present live to the judges |

- Building before the event is allowed, because Round 1 expects a finished project. Code can go in the repo from today.
- We haven't read the judging criteria or the submission rules yet. They're behind "Read More" on Unstop. Check them before we cut scope (see D27).

**D26: Repo stays `noxious1619/SheildArc`, public, as of 2026-12-10.** We push to the existing remote. Never commit secrets or `.env` files. If it gets renamed later, GitHub redirects the old URL; run `git remote set-url` anyway.

**D27: Seven days, not three, and two rounds.** Consequences:
- Run the speed test first (plans/02); it blocks Branch 1.
- What Round 1 needs on 17 Dec: Branch 1 (blockers + shield) and Branch 2 (parent dashboard) working end to end, plus a recorded demo video. Online judges can't run Ollama, Windows policies or the extension themselves, so the video and README carry Round 1.
- Round 2 (8 hours on site) is for polish, rehearsal and stretch items. Don't start new features there.
- The ~85 h estimate in findings/01 was for all 20 features; Branches 3–4 stay stretch.
- If the rules require submitting a GitHub link, the repo must be public (it is) or the judges must be given access.

## Options considered
- Make the repo private until 17 Dec: hides work in progress, but adds an access step at submission. Dishant chose public.
