# 01 — Product Overview

- **Date:** 2026-12-09
- **Source:** Dishant's planning doc (tabs *idea*, *what is gonna look like*, *difficulty level*, *pages*), summarized
- **Status:** Draft. Scope is not final; see [open questions](../decisions/README.md#open-questions)

## One-liner

A family safety shield for Windows laptops and Chrome/Edge. AI runs **on the family's own device** and understands context instead of relying on blocklists. Kids earn screen time by playing safety mini-games.

## The problem

Classic parental controls rely on URL blocklists, keyword regex and crude image filters. Kids can bypass them with Incognito or another browser. They also block homework, cost monthly fees, and make parents feel like spies. They also miss 2026-era threats: harmful memes, AI-companion chatbots, doxxing in photos, and manipulative dark patterns.

## Pitch pillars (for judges)

1. **Zero-cloud local AI.** Near-zero inference cost per family and private photos never leave the device. Demo it in Airplane Mode.
2. **Intent-aware, not blocklists.** Tells a Physics lecture apart from a prank video.
3. **Reduces household fights.** Play-to-Earn arcade, Ask-Permission flow, and a Report Card instead of browsing history.

## Architecture (as planned)

- One **localhost backend** (FastAPI *or* Node.js) + SQLite + WebSocket on the demo laptop, so everything keeps working offline.
- **Chrome MV3 extension** with an Offscreen Document. It holds the WebSocket and runs on-device models (NSFWJS/ONNX).
- **Windows companion agent**: Chrome + Edge registry policies, Parent PIN, a 2-process watchdog, and a tamper heartbeat.
- **Parent Command Center** web app on localhost (Next.js/React).
- **Safety Arcade**: HTML5 Canvas/React mini-games.

## Build plan — 4 sequential Git branches

Each merge should leave a demoable product.

| # | Branch | Builds | Stage moment |
|---|---|---|---|
| 1 | `feat/blockers-shield` | Windows agent (registry lockdown, PIN, watchdog). MV3 extension: pre-paint blur + local unblur, Instagram block + countdown, Shorts hider, self-harm search shield, lookalike/phishing banner, site blocker + bedtime | Airplane Mode blur; self-harm search shows the breathing screen; Edge lockdown holds |
| 2 | `feat/parent-dashboard` | 4 presets, <1s live toggles, tiered alert feed, hash-chained tamper log, screen-time controls, **Reset Demo**, Red-Team test page | Flip a toggle and Chrome changes in <1s; a Red-Team threat triggers a critical alert |
| 3 | `feat/safety-arcade` | 3 mini-games (Turbo Shield, Photo Clue Detective, Trust Trap Simulator — Easy Mode 8–12), Shield Coins, badges, Safety Literacy Score, feature-flagged Play-to-Earn | Win a 20s Demo Mode round and +10 min unlocks Instagram |
| 4 | `feat/demo-extras` | 1–2 AI add-ons, Dev Mode toggle (behind PIN), rehearsal script | 3-min flow: Setup Lock → Red-Team Attack → Airplane Blur → Dashboard Override → Arcade Reward → Reset |

**AI add-ons (pick from):** Meme/coded-visual shield (VLM) · Anti-doxxing pre-send guard · Tab-audio Ear-Guard · AI-Watching-AI chatbot supervisor · Reality Lens (dark patterns) · Study-vs-Distraction YouTube gatekeeper · Natural-language rule setup · Senior scam shield.
The doc's top recommendation: **AI-Watching-AI Supervisor** or **Anti-Doxxing Guard**.

## Features by difficulty (from the doc, 3-day hackathon estimates)

| Tier | Features | Est. |
|---|---|---|
| 1 Hardest | Tab-audio Ear-Guard · Pre-paint blur + local NSFW model · Anti-doxxing pre-send | 6–12 h each |
| 2 Hard | 4 games + Play-to-Earn · Meme shield (VLM) · AI chatbot supervisor · Reality Lens · Watchdog + heartbeat · <1s sync + Ask Permission | 3–12 h each |
| 3 Medium | Instagram timer + lock · YouTube study gatekeeper · NL rule setup · Lookalike/login-form detector · Senior scam shield | 2–4 h each |
| 4 Easy | Dashboard + tamper log + report card · Shorts hider · Registry lockdown + PIN + Dev Mode · Self-harm shield · Site blocker + bedtime · Red-Team page + presets + Reset | 1–5 h each |

**Total ≈ 85 h** (midpoints, 20 features). See [findings](../findings/01-design-review.md#scope-vs-time) for the scope risk.

## Screens (16) and design status

Build order is by judge impact (doc, *pages* tab). Status: ✅ design exists in `ShieldArc media/`, ⏳ not designed yet.

| Impact | Screen | Design |
|---|---|---|
| 1 | Self-Hosted Red-Team Demo Sandbox | ⏳ |
| 2 | Live Control Room & AI Rule Bar | ✅ Parent Dashboard |
| 3 | Pre-Paint Blur, Meme Shield & Reality Lens | ✅ |
| 4 | Site Block, Bedtime & Ask Permission | ✅ |
| 5 | AI-Watching-AI Chatbot Supervisor Bar | ✅ |
| 6 | Self-Harm Crisis & Breathing Screen | ✅ |
| 7 | Real-Time Alert Feed & Tamper Audit Log | ✅ |
| 8 | Extension Popup & X-Ray HUD | ✅ |
| 9 | Pre-Send Anti-Doxxing Redaction Modal | ✅ |
| 10 | Mini-Game Arena & Reward Modal | ⏳ (Dishant doing separately) |
| 11 | Phishing, Lookalike & Senior Scam Modal | ⏳ |
| 12 | Study Mode & Audio Ear-Guard Overlay | ⏳ |
| 13 | Windows Companion Agent & Dev Mode Console | ⏳ |
| 14 | Safety Arcade Hub & Leaderboard | ⏳ |
| 15 | Digital Safety Report Card & Talk Coach | ⏳ |
| 16 | Parent PIN Unlock & Preset Selector | ✅ |

There are also designs for screens not in the list of 16: **Blocked Sites, Bedtime & Timers** (a dashboard tab), **Parent PIN Override Popup** (an in-page modal), and the **Brand Logo**.

> "If you nail Screens 1–8 cleanly with zero crashes, you already have a podium-level demo." (planning doc)
