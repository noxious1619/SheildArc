# ShieldArc — Project Docs

Everything about the project that isn't code goes here.

| Folder | What goes in it | When it's written |
|---|---|---|
| [`plans/`](plans/) | Ideas, scope, what we want to build and in what order | Early, and updated as scope changes |
| [`findings/`](findings/) | Research, design reviews, spikes, "we tried X and learned Y" | Any time we learn something |
| [`decisions/`](decisions/) | One file per decision: what we chose, what we didn't, and why | When a choice is settled |
| [`implementation/`](implementation/) | Step-by-step build plans for a branch or feature | **Only after** the related plans and decisions are settled |

## Current docs

- [plans/01-product-overview.md](plans/01-product-overview.md) — the idea, the 4-branch plan, features, and screens (summary of the planning doc)
- [findings/01-design-review.md](findings/01-design-review.md) — what the 12 design images show, and the gaps/inconsistencies found
- [findings/02-hackathon-rules.md](findings/02-hackathon-rules.md) — Unstop rules, judging criteria, and how ShieldArc maps to them
- [decisions/README.md](decisions/README.md) — decision log, template, and the list of open questions
- [decisions/01-kickoff-decisions.md](decisions/01-kickoff-decisions.md) — AI runtime, backend, presets, Instagram timer, license
- [decisions/02-ai-stack-and-scope.md](decisions/02-ai-stack-and-scope.md) — two-tier local AI, committed Screens 1–8, Windows agent, benchmark gate
- [decisions/03-tamper-offline-and-labels.md](decisions/03-tamper-offline-and-labels.md) — tamper detection, heartbeats, DNS opt-in, honest labels, offline assets
- [decisions/04-windows-account-edge-failclosed.md](decisions/04-windows-account-edge-failclosed.md) — standard account, admin split, Edge block, fail-closed, claim wording, warm Ollama
- [decisions/05-hackathon-timeline-and-repo.md](decisions/05-hackathon-timeline-and-repo.md) — event dates (Round 1: 17 Dec online, Round 2: 19 Dec Delhi), repo stays public
- [decisions/06-submission-prep-and-llm-endpoint.md](decisions/06-submission-prep-and-llm-endpoint.md) — Round 1 prep (repo, README with credits, demo video), Ollama via OpenAI-style endpoint
- [decisions/07-plan-review-and-hardware.md](decisions/07-plan-review-and-hardware.md) — plan review: lanes, PIN for graceful-pause, testing discipline, laptop roles, verified versions
- [decisions/08-safety-arcade-games.md](decisions/08-safety-arcade-games.md) — Safety Arcade: 3 games, Easy Mode only (Dishant)
- [plans/03-safety-arcade-spec.md](plans/03-safety-arcade-spec.md) — arcade product and design spec
- [decisions/09-speed-test-and-rule-bar-design.md](decisions/09-speed-test-and-rule-bar-design.md) — speed test outcomes, Rule Bar action design, model choice
- [findings/03-speed-test-results.md](findings/03-speed-test-results.md) — measured numbers (Lokesh's laptop; Dishant's pending)
- [implementation/01-implementation-plan.md](implementation/01-implementation-plan.md) — full build plan: team workflow, file ownership, Phase 0 → Phase 9
- [implementation/02-arcade-implementation-plan.md](implementation/02-arcade-implementation-plan.md) — arcade build plan (Phase 9)

Claude Code reads [`CLAUDE.md`](../CLAUDE.md) at the repo root: ownership, workflow and hard rules in one page.
- [plans/02-speed-test-checklist.md](plans/02-speed-test-checklist.md) — 1-hour benchmark on the demo laptop (gate for the Branch 1 plan)

## Source of truth

- Planning doc (Dishant): https://docs.google.com/document/d/1FKmmZtijvcKr6lQBRiTlvylqc2dvj7ai8P17vV1VAC4/edit — tabs: *idea*, *what is gonna look like*, *difficulty level*, *pages*
- Design images: [`../ShieldArc media/`](../ShieldArc%20media/)

The Google Doc is where brainstorming happens. Once something is agreed, write it down here so it's versioned with the code.

## Conventions

- File names: `NN-short-kebab-name.md` (e.g. `02-ai-model-choice.md`), numbered in the order they were written.
- Put the date and author at the top of each doc.
- Don't delete superseded docs. Mark them `Status: Superseded by <link>` so the history stays readable.
