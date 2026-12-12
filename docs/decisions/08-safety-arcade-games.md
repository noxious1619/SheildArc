# 08 — Safety Arcade: 3-Game Lineup & Hackathon Fast-Mode Scope

- **Date:** 2026-12-12
- **Deciders:** Lokesh, Dishant
- **Status:** Accepted
- **Supersedes (partial):** D8 stretch item (*Trap Check Arena*) in [02-ai-stack-and-scope.md](02-ai-stack-and-scope.md), and the 4-game placeholder (*Turbo Shield, Glitch Hopper, Feed Patrol...*) in [01-product-overview.md](../plans/01-product-overview.md)

## Context
Earlier planning docs referenced either a single stretch mini-game (*Trap Check Arena*, D8) or a 4-game lineup (*Turbo Shield, Glitch Hopper, Feed Patrol, ...* in `feat/safety-arcade`). With Round 1 on **2026-12-17** and Round 2 on **2026-12-19**, we need a locked, realistic arcade scope that reinforces ShieldArc's core safety suite (Screens 1–8) without risking core delivery or breaking our 100% offline/Airplane Mode guarantee.

*(Note: Decision `08` was previously penciled in for speed-test results in [07](07-plan-review-and-hardware.md); this decision takes `08` and `D36–D40`, and speed-test results will take `09` when recorded.)*

## Decision

**D36: Lock the 3-game Safety Arcade lineup and strict build order (Most Difficult → Least Difficult).**
1. **Turbo Shield** *(High-Speed 3-Lane Racer)* — HTML5 Canvas 60 FPS reflex racer.
2. **Photo Clue Detective** *(Pre-Upload Privacy Scanner)* — Pictorial tap-to-spot privacy quiz.
3. **Trust Trap Simulator** *(AI & Stranger Chat Defender)* — Pure-React branching dialogue simulator.

**D37: Hackathon Fast-Mode Rule — Easy Mode (Ages 8–12) ONLY.**
- To ship reliably before submission, **only Easy Mode (Ages 8–12)** is built and shipped across all 3 games.
- **Hard Mode (Ages 13–16) is deferred to V2:** No Hard Mode gameplay logic, tracks/themes, content banks, or assets are built for the hackathon.
- Where a Start screen shows a difficulty toggle for pitch visibility, **Hard (Ages 13–16)** must appear strictly as a disabled **"Coming Soon"** pill/badge.

**D38: Unified Progression Economy & Feature-Flagged Play-to-Earn.**
- All 3 games share **Shield Coins**, streaks, unlockable badges, and a **Safety Literacy Score** synced live to the local Node.js backend (`http://127.0.0.1:4000`) and displayed on the Parent Dashboard.
- Integration with the Instagram timer's `+10m` bonus remains cleanly decoupled behind `ENABLE_ARCADE` (D8) so the core **Ask Parent** approval loop never depends on the arcade.

**D39: Strict Offline / Airplane Mode Compliance for the Arcade.**
- Every sprite, SVG scene, sound effect (local `.mp3` or Web Audio API synthesis), icon, and font (`Plus Jakarta Sans` via local `.woff2` / `next/font/local` or `@fontsource-variable/plus-jakarta-sans`) MUST be bundled locally inside `apps/dashboard/`.
- Zero external CDNs, zero third-party image URLs, zero remote audio/font fetches.

**D40: Core Safety Suite (Screens 1–8) Remains Non-Negotiable Priority.**
- The Safety Arcade is built in `feat/safety-arcade` only after core safety deliverables (Dec 17 Round 1) are green, or by a dedicated slice that never blocks core stability.

**D41: Synthesized Web Audio API SFX & Stage-Ready Demo Economy.**
- All 6 Turbo Shield sound effects use **synthesized Web Audio API tones** (zero `.mp3` files, zero licensing/path friction, 100% offline). Initialize/resume `AudioContext` on the **Play** button click to satisfy Chrome's autoplay policy.
- **Vehicle Unlock Prices:** **Neon Hover-Bike = 60 coins**, **Cyber-Drone = 150 coins** (so a single run can demonstrate a live unlock on stage).
- **Judge Demo Mode:** Shortens the Turbo Shield run timer from `60s` to `20s` with a `2x` coin multiplier so the full play → unlock → Parent Dashboard sync loop works fast in front of judges.

## Superseded Items
- **D8 (`02-ai-stack-and-scope.md`):** *Trap Check Arena* as stretch item #1 is superseded by this 3-game Safety Arcade lineup. The `ENABLE_ARCADE` flag and Ask-Permission decoupling in D8 remain **unchanged**.
- **`01-product-overview.md` (Line 37):** The 4-game placeholder (*Turbo Shield, Glitch Hopper, Feed Patrol...*) is superseded by the 3-game lineup in **D36**.
- **`01-implementation-plan.md` (Line 970):** *Trap Check Arena* in Phase 7 Stretch is superseded by the 3-game Safety Arcade in [02-arcade-implementation-plan.md](../implementation/02-arcade-implementation-plan.md).

## Consequences
- **Easier:** Clear scope cut (Easy Mode only) eliminates duplicate asset/content work; strict build order tackles the hardest Canvas game (*Turbo Shield*) first while energy is high.
- **Harder:** None on core safety—decoupling via `ENABLE_ARCADE` and additive DB tables ensures zero regression risk to Screens 1–8.
- **Next:** Follow [03-safety-arcade-spec.md](../plans/03-safety-arcade-spec.md) for Stitch design & pre-assets, and [02-arcade-implementation-plan.md](../implementation/02-arcade-implementation-plan.md) for code.
