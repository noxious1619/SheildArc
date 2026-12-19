# 01 — Design Review of the 12 Images

- **Date:** 2026-12-09
- **Reviewed:** all 12 PNGs in `ShieldArc media/`, compared against the planning doc
- **Status:** Open. The items under "Inconsistencies" need a decision from Dishant and Lokesh

## Design system (from *Final Brand Logo*)

| Token | Value |
|---|---|
| Primary Brand Blue | `#1A75FF` |
| Deep Trust Navy | `#163A7A` |
| Soft Sky Blue | `#96C2FF` |
| Charcoal Ink | `#141619` (also the dark cards) |
| Wordmark font | Plus Jakarta Sans ExtraBold |
| Mono font | Used for hashes, domains, ms timings |
| Icon sizes | 16 / 32 / 48 / 64 px (fits Chrome extension icon needs) |

Visual language: light grey canvas, white rounded cards, dark "proof" cards for technical trust signals (hash ledger, DNR engine, privacy guarantee), pill badges, and severity colours (Critical red, High amber, Medium blue, Info grey/green).

**Repeated trust chips:** `Chrome Sync <1s · Local`, `0 Bytes Uploaded`, `NN ms · Local WASM/ONNX/VLM/SLM`, `SHA-256 Verified`. These are the product's core story. Every number shown must be real or clearly labelled as demo.

## What each design adds beyond the doc

| Image | Notable functionality |
|---|---|
| Parent PIN Unlock & Preset Selector | 4-digit keypad; "3 attempts left", failed attempts logged; preset cards list their guards; *Currently Enforced* card; mini Lock Ledger |
| Parent Dashboard (Control Room) | Top + side nav; NL rule bar + **Apply Live**; 6 guard toggles + Strict/Balanced sensitivity; blocked-domain chips; live +10 min request card; 0 Bytes card; alert feed w/ filters; screen-time gauge with **+5m** / **Lock Now** |
| Alert Feed & Tamper Audit | Stat tiles; searchable, filterable alert stream with source tags; Ask-Permission queue; hash-chained ledger with **Verify Chain** and **Export JSON** |
| Blocked Sites, Bedtime & Timers | Domain blocklist with categories (Social/Chat/Streaming/Custom), per-site toggle + delete, one-tap add; bedtime start/end + **weekday picker**; per-site daily timers with +5m/Pause; DNR engine status card |
| Extension Popup & X-Ray HUD | Preset + guard count, screen-time left, 4 quick toggles, per-image inspection list (ms, model, verdict), avg inference, 0 B sent |
| Site Block & Ask Permission | Reason chips (Homework / Just 10 mins / Finish a message) + optional note; **Play Mini-Game (+10m)** button; bedtime countdown; daily screen-time; "enforced locally" rule card |
| Pre-Paint Blur, Meme Shield & Reality Lens | Mock site `social-feed.local`; masked image with **Parent PIN Override**; meme card "Keyword Filter: Missed / VLM Shield: Caught"; numbered Reality Lens callouts (fake urgency, hidden cost) |
| Pre-Send Anti-Doxxing | Mock `social-feed.local/compose`; photo PII box + auto-blur toggle; caption risk highlights + AI safe rewrite; Cancel / Keep Editing / **Sanitize & Post Safely** |
| AI-Watching-AI Supervisor | Mock `companion-ai.local` ("NovaChat"); per-turn Safe badges; flagged message with highlighted phrases + trigger scores; grounding pause; input locked until **Parent PIN Unlock** |
| Parent PIN Override Popup | In-page PIN modal with scope choice: **This Item Only** vs **Pause 10 Mins** |
| Self-Harm Crisis & Breathing | 4-4-4 breathing animation + Pause Motion; Tele-MANAS 14416, CHILDLINE 1098, findahelpline.com; **Send Ping** to trusted parent; grounding checklist; privacy: query not saved, parent alert omits search words |

Good sign: the mock sites (`social-feed.local`, `companion-ai.local`) already match the "Red-Team sandbox" idea. Demos run against pages we control.

## Inconsistencies to resolve

1. **3 presets vs 4.** The doc says Kid / Teen / Adult Focus / **Senior**. The designs show only Kid / Teen / Focus. Senior is part of the pitch (scam shield), but screen 8 isn't designed yet. Decide: keep Senior, or drop it?
2. **Instagram in Kid Mode contradicts itself.** The Kid preset card says "Instagram Blocked" + "30m Limit". The Dashboard has *Block Instagram* **off**. The Blocked Sites page shows Instagram as a 30m timer. Pick one: blocked, *or* timed.
3. **Nav label drift.** The Dashboard top nav says "Audit Log", while other screens say "Tamper Audit". Small fix, but pick one.
4. **Popup shows 4 guards but says "6/6 Guards Active".** The 6 are probably the dashboard's 6 toggles. Fine, but worth a consistent definition of "guard".
5. **"Local VLM 44 ms" / "Local SLM 31 ms" claims.** NSFWJS/ONNX classifiers can plausibly hit tens of ms. A vision-language model or LLM reading memes, photos and chats **on-device at ~40 ms is not realistic** on a normal laptop. This collides with the "0 Bytes Uploaded" promise. See open question Q1 in [decisions](../decisions/README.md#open-questions).
6. **Play-to-Earn links point to screens that don't exist yet.** The block screen and dashboard reference mini-game rewards; the Arcade screens (13/14) aren't designed.
7. **Repo name typo.** The GitHub repo and local folder are `SheildArc`; the brand is `ShieldArc`. README is fixed; the repo keeps its name for now (decision 05).

## Scope vs time

- The doc's own estimates add up to **~85 hours** for all 20 features, for 2 people in a 3-day hackathon, before integration, demo rehearsal and sleep.
- The hardest feature (Ear-Guard, 8–12 h) has **no design** and sits low in judge-impact order (#12). It's the most obvious cut.
- Recommendation: lock the **Screens 1–8** backbone as the committed scope. Treat everything else as stretch, in the doc's impact order.

## To verify before the demo

- ~~Helpline numbers and links (Tele-MANAS 14416, CHILDLINE 1098, findahelpline.com) still work.~~ Checked 20 Dec 2026 (Dishant, web search):
  - **Tele-MANAS 14416** (alternate 1-800-891-4416): working, free, 24/7, 20 languages. The Health Ministry confirmed it for World Mental Health Day, Oct 2026 ([PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2321522&reg=48&lang=2)).
  - **1098** still works, but it is no longer run by the CHILDLINE India Foundation. The Ministry of Women and Child Development moved it to the states and connected it to the 112 emergency system (ERSS-112), state by state ([PIB](https://www.pib.gov.in/PressReleasePage.aspx?PRID=1933794&reg=48&lang=2), [Haryana WCD](https://wcdhry.gov.in/child-help-line-chl/)). The breathing page's label "CHILDLINE India" should read **"Child Helpline 1098"** (Lane A, `apps/extension/src/pages/breathing.html`).
  - **findahelpline.com** is live and lists Tele MANAS ([findahelpline.com](https://findahelpline.com/organizations/tele-manas)).
- ~~Whether the hackathon rules allow pre-built work~~: yes (decision 05).
- Chrome + Edge registry policies need admin rights on the demo laptop.
