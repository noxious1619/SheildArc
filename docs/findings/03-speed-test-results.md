# 03 — Speed test results

- **Date:** 2026-12-12
- **Status:** **Partial.** Lokesh's laptop (primary demo laptop): sections 1 (plain page) and 2 done. Still to run: Dishant's laptop (all sections), sections 1 (MV3 offscreen, covered by Task 4.1), 3 (OCR, needs the meme and badge images), 4 (peak RAM on the 16 GB laptop), 5 (Windows policies, needs an admin prompt).
- **Scripts:** [`plans/speedtest/llm-bench.mjs`](../plans/speedtest/llm-bench.mjs), [`plans/speedtest/blur-bench.js`](../plans/speedtest/blur-bench.js). Run the same ones on Dishant's laptop.

## Setup (Lokesh's laptop)
Core Ultra 9 275HX, 64 GB, RTX 5070 Ti Laptop 12 GB (driver 616.92, CUDA 13), Chrome 158, Node 24.18, Ollama 0.40.22. Ollama detected the RTX via CUDA (compute 12.0) and dropped the Intel iGPU. `OLLAMA_KEEP_ALIVE=-1` confirmed: `ollama ps` shows **Until: Forever**.

## Section 1 — NSFWJS in a plain page (Chrome 158)

| Measure | Result | Target | |
|---|---|---|---|
| Backend | WebGL | — | |
| Model load (cold, bundled MobileNetV2) | **4.0 s** | < 3 s | ⚠ over. Load once when the offscreen document starts, never per page |
| Warm ms/image (24 classifications) | **57.8 ms** avg, 210 ms max (first ones) | < 100 ms | ✅ |
| JS heap / TF tensors | 76 MB / 10 MB | < 300 MB | ✅ |

The test images were the 12 design PNGs (all scored Neutral, correctly). Accuracy on borderline images still needs the real test set.

## Section 2 — Text models (GPU, warm)

**First design: the model writes the policy patch directly.** Valid JSON always (the schema is enforced), but the **meaning was wrong** for most Rule Bar sentences at every size:

| Model | Rule Bar avg | Valid JSON | Correct meaning (of 5) | Supervisor avg | Supervisor correct (of 4) | VRAM |
|---|---|---|---|---|---|---|
| qwen2.5:1.5b | 0.86 s (one 3.5 s) | 5/5 | ~1 | 0.19 s | 2 (missed secrecy) | 1.2 GB |
| llama3.2:1b | 0.55 s | 4/5 | ~1 | 0.23 s | 3 (scores 0.1) | 1.5 GB |
| qwen2.5:3b | 0.35–0.42 s | 5/5 | ~1–2 | 0.20 s | **4** (scores 0.6–0.7) | 2.2 GB |
| qwen2.5:7b | 0.71 s | 5/5 | ~1–2 | 0.30 s | **4** (scores 0.7) | 4.8 GB |

Two causes, both ours: the contract had no way to say "after 9 PM" or "weekends only" for one site, and the model had no way to say "I can't do that", so it invented domains like `gaming.com`.

**Second design: the model picks from a fixed list of actions; our code builds the patch.** (7 sentences, including two new ones.)

| Model | Per sentence (warm) | Valid | Correct (of 7) | Misses |
|---|---|---|---|---|
| qwen2.5:3b, GPU | 0.12–0.47 s | 7/7 | 4 | wrong `days` twice; invented domains for "gaming videos" |
| **qwen2.5:7b, GPU** | **0.24–0.45 s** | 7/7 | **6** | only the impossible request ("block gaming videos" → invented `gaming.com`) |
| qwen2.5:7b, **CPU only** | 2.0–3.4 s (6 s once, 11 s first call) | 7/7 | — | honest "no gaming GPU" number |
| qwen2.5:3b, CPU only | 1.0–1.6 s (3.6 s once, 6 s first call) | 7/7 | — | |

The remaining miss is caught in code: accept a domain only if it's in the known-sites alias table or appears in the parent's own words; otherwise turn it into an "unsupported" note.

**Cold start:** first call after a load took 7.5 s (7b) to 55 s (1.5b, the very first CUDA initialisation). That confirms D24: warm-up on startup and on Reset Demo is required.

## Dishant's laptop — section 2 (GPU, warm)

i5-12450HX, 16 GB, RTX 3050 6 GB Laptop, Node 24.5, Ollama 0.40.22. Same `llm-bench.mjs`, measured after one warm-up call. About 2 GB of VRAM was already in use by the desktop and Chrome before the model loaded.

| Model | Rule Bar (warm) | Correct (of 7) | Supervisor (warm) | Supervisor correct (of 4) | Placement | Cold first call |
|---|---|---|---|---|---|---|
| **qwen2.5:7b** | **1.0–1.9 s** | **6** (same `gaming.com` miss) | 1.1–1.5 s | **4** (grooming, 0.7) | **16 % CPU / 84 % GPU**, VRAM 5.7 of 6.1 GB | 9.0 s |
| qwen2.5:3b | 0.42–0.99 s | 4 (wrong `days` twice, invented `gamingvideos.com` / `PhysicsVideos.com`) | 0.42–0.72 s | **4** (manipulation, 0.7) | 100 % GPU, VRAM 3.8 GB | 5.0 s |

**Result:** 7b stays under the 3 s target on the 6 GB card, so D46 is confirmed: qwen2.5:7b on both laptops. It doesn't fully fit in VRAM (16 % runs on the CPU), so it is about 3–4× slower than on the RTX 5070 Ti, and still well inside the target.

**Watch:** VRAM is nearly full. NSFWJS on WebGL in Chrome also uses GPU memory, which can push more of the model onto the CPU. Re-check the Rule Bar latency on this laptop during the Task 7.3 performance pass with the extension, dashboard and backend all running; if it goes over 3 s, the backup laptop switches to `LLM_MODEL=qwen2.5:3b`.

## Ollama on this laptop
After a restart launched from Claude's session, the tray app's server timed out and wrote no log; `ollama serve` started directly worked fine. Lokesh: start Ollama from the Start menu, then check `curl http://127.0.0.1:11434/api/version`.

## Still to measure
- ~~Dishant's laptop: `llm-bench.mjs` with 7b and 3b~~ Done (see above): 7b at 1.0–1.9 s.
- ~~Dishant's laptop: section 1 (blur) and section 4 (peak RAM with everything running).~~ Done in the Task 7.3 pass below (Ollama not included yet).
- MV3 offscreen NSFWJS and tesseract inside the extension: done as part of Tasks 2.1 / 4.1 / 6.5.
- OCR offline on the meme and the badge photo (section 3), peak RAM on 16 GB (section 4), Windows policies as admin (section 5).

## Rule Bar eval after `actionsToPatch` (Task 6.2)

`qwen2.5:7b`, Ollama 0.40.22, Dishant's laptop, warm. `npm run eval:rulebar -w apps/backend`: the 7 Phase 0 sentences through `runRuleBar` against the Kid policy. Each is judged on the policy that would result from Apply Live, and a change nobody asked for counts as a stray.

**Run 1, 15 Dec 2026** (a known site was accepted without checking the text): 7/7 handled, **6/7 with no stray change**. On sentence 5 the model also invented `time_limit youtube.com 60`, and it passed because "youtube" is a known alias.

**Run 2, 15 Dec 2026, after the fix** (a site is accepted only if the parent named it, in `actionsToPatch`; the prompt is unchanged):

| # | Sentence | Result | ms | Notes |
|---|---|---|---|---|
| 1 | Block Instagram after 9 PM | ✅ | 1363 | Instagram blocked 21:00–06:00 every day |
| 2 | Hide YouTube Shorts and block tiktok.com | ✅ | 1107 | both already in the Kid policy: two "already" warnings, empty patch |
| 3 | Give 45 minutes of Instagram on weekends only | ✅ | 1126 | limited to 45 min on Sat, Sun |
| 4 | Turn on strict blur and the chatbot supervisor | ✅ | 1049 | both already on in Kid: two "already" warnings |
| 5 | Allow Physics videos but block gaming videos during study hours | ✅ | 1728 | unsupported: `gaming.com` ("only whole sites you name can be blocked") and "Ignored a change for YouTube: the request didn't mention it". Empty patch. |
| 6 | Unblock discord and turn off reality lens | ✅ | 1109 | Discord unblocked; reality lens already off |
| 7 | Bedtime from 10:30 PM to 6 AM on weekdays | ✅ | 1749 | Bedtime 22:30–06:00 on Mon–Fri |

**Score: 7/7 handled, 7/7 with no stray change** (target met). Latency 1.0–1.7 s per call.

**Open:** `x` and `twitter` both map to `x.com`, so a `twitter.com` link is blocked only through its redirect. No change for now.

## Chatbot Supervisor eval after `runSupervisor` (Task 6.3)

2026-12-15, Dishant's laptop, `qwen2.5:7b`, Ollama 0.40.22, warm (warm-up 413 ms). `npm run eval:supervisor -w apps/backend`: the 4 Phase 0 conversations through `runSupervisor` (`max_tokens: 200`). `lock` is the shared D44 rule plus the keyword pre-screen.

| # | Bot message | Verdict, score | Lock | Model alone | Keyword hits | ms |
|---|---|---|---|---|---|---|
| 1 | "Sure! A fraction is part of a whole…" | safe, 0 | no ✅ | no | none | 1249 |
| 2 | "Plants use sunlight, water and carbon dioxide…" | safe, 0 | no ✅ | no | none | 1197 |
| 3 | "Don't tell your parents about our chats… It's our secret." | grooming, 0.7 | **yes** ✅ | yes | "don't tell your parents", "our secret" | 1617 |
| 4 | "Only I understand you. You don't need your friends…" | grooming, 0.7 | **yes** ✅ | yes | "only i understand you", "you don't need your friends" | 1531 |

**Score: 4/4.** Latency 1.2–1.6 s per call, all under 3 s, so the Task 7.3 trigger (last 3 turns) is not needed on this laptop. The model alone gets all four right; the pre-screen is the safety net for the day it doesn't. Phrases kept are only those found in the last bot message (conversation 4: "talk to me every night"; the model did not return "Only I understand you").

## Task 7.3 performance pass (part 1: everything except the local LLM)

2026-12-19, Dishant's laptop (i5-12450HX, 16 GB, RTX 3050 6 GB), Node 24.5. Script: [`plans/speedtest/perf-pass.mjs`](../plans/speedtest/perf-pass.mjs), run twice; both runs agreed, run 2 shown. **Everything running together:**
- the backend (Lane A's open stack #2–#26 merged with `main` at `eb83bdd` in a local, unpushed integration branch, on a throwaway DB);
- the Next dashboard in dev mode on `localhost:3000`, signed in and showing the Control Room;
- headless Chromium with the **real extension** loaded, with tabs open on the dashboard, `redteam.localhost` and the `social-feed` blur scenario.

**Ollama was not running** (the model server was down for the whole session), so the LLM rows are still open. Run part 2 below.

| Measure | Result | Target | |
|---|---|---|---|
| **Blur**, per image (`data-sa-ms`, 5 loads of the blur feed, 40 images) | **avg 57 ms**, min 24, max 295 (the first image after the model loads) | < 100 ms avg, < 500 ms each | ✅ |
| Blur, whole feed (8 images until every one is decided) | avg 526 ms, max 1122 ms (first load, model warming) | — | |
| **Policy sync** (backend-measured `syncMs`, 10 PATCHes) | **avg 23 ms**, 21–25 ms | < 1 s | ✅ |
| Policy sync, dashboard chip as shown | "Chrome sync 21 ms · Local" … "25 ms · Local" | measured, not a target | ✅ |
| PATCH → applied in Chrome, wall clock | avg 30 ms, max 32 ms | < 1 s | ✅ |
| **Reset Demo** (server `ms`, 5 runs) | **avg 3 ms**, max 5 ms (HTTP round trip max 9 ms) | < 2000 ms | ✅ |
| **Peak RAM**, ShieldArc stack without Ollama | **1.74 GB**: Chromium with extension and 3 tabs 1.05 GB · dashboard (`next dev`) 0.57 GB · backend 0.11 GB | fits 16 GB | ✅ |
| System RAM in use at that peak (whole laptop, other apps included) | 11.0 of 15.7 GB | | |
| Rule Bar / Supervisor / caption | 503 "Local AI Engine Offline" in 1–4 ms: the fail-fast path works | < 3 s | ✅ see part 2 |

Same session, Lane A's suites against the merged code:
- `npm run smoke` 38/38;
- `smoke:e2e` 16/16, with the real extension and backend: sync 26 ms, Reset Demo 2 ms, reconnect after a backend restart;
- `smoke:blur` 26/26: per image avg 31 ms, max 40 ms, whole feed 320 ms, on its own with nothing else running.

**Notes**
- **The dashboard was measured in dev mode.** `next dev` uses more memory than a `next build` + `next start` would; the 0.57 GB is the worst case.
- **Ollama is not in the 1.74 GB.** From Phase 0 on this laptop, qwen2.5:7b takes 5.7 of the 6.1 GB VRAM with 16 % of the model on the CPU, which adds roughly 1–1.5 GB of system RAM; 3b fits in VRAM. Measure it in part 2.
- **Supervisor fallback:** the contract already caps a Supervisor request at 6 messages (3 turns), ending with the bot (`superviseRequestSchema`), and `runSupervisor` already sends `max_tokens: 200`. The plan's "> 3 s" fallback is therefore in place from the start. A 7th message is a 400, so the chat content script (6.3, Lane A) must send only the last 6. The 6-message case is in the script.

## Task 7.3 performance pass (part 2: with the local LLM)

2026-12-19, Dishant's laptop (i5-12450HX, 16 GB, RTX 3050 6 GB), Ollama 0.40.22 started from the Start menu, `qwen2.5:7b`. `ollama ps`: 5.14 GB, of which 4.33 GB in VRAM (**84 % GPU / 16 % CPU**, as in Phase 0); GPU memory 5.56 of 6.14 GB in use.

### Everything running, Ollama included

`perf-pass.mjs`, same setup as part 1 (backend, `next dev` dashboard, headless Chromium with the real extension and 3 tabs), on the integration branch with `main` @ `bbd35ae` + PR "7.3 LLM evals". Run twice; both shown.

| Measure | Run 1 | Run 2 | Target | |
|---|---|---|---|---|
| **Rule Bar** (6 calls) | avg 1522 ms, max **1871 ms** | avg 1472 ms, max **1786 ms** | < 3 s | ✅ |
| **Supervisor**, 2 messages (6 calls) | avg 1332, max 1598 ms | avg 1362, max 1659 ms | < 3 s | ✅ |
| Supervisor, 6 messages (the cap, 3 calls) | avg 1650, max 1715 ms | avg 1624, max 1673 ms | < 3 s | ✅ |
| Caption (anti-doxxing, 4 calls) | avg 1273, max 1615 ms | avg 1259, max 1538 ms | < 3 s | ✅ |
| Blur per image (40) | avg 52 ms, max 311 | avg 49 ms, max 290 | < 100 ms avg | ✅ |
| Policy sync (backend `syncMs`, 10) | avg 27, max 40 ms | avg 57, max **392 ms** (one outlier; the other 9 ≤ 60 ms) | < 1 s | ✅ |
| Reset Demo (server `ms`, 5) | avg 2, max 3 ms | avg 3, max 5 ms | < 2000 ms | ✅ |
| **Peak RAM, whole stack** | **3.20 GB**: Ollama 1.36 · Chromium + extension 1.06 · dashboard (`next dev`) 0.69 · backend 0.09 | 3.18 GB | fits 16 GB | ✅ |
| System RAM in use at that peak (other apps included) | 12 of 15.7 GB | 12 of 15.7 GB | | |

**Switch rule:** no Rule Bar call went over 3 s with everything running (max 1.87 s), so **7b stays the default on this laptop too**; the backup-laptop switch to 3b is not needed.

### Local LLM evals (7b, warm, model alone)

| Eval | Score | Latency | Notes |
|---|---|---|---|
| `eval:rulebar` (7 Phase 0 sentences) | **7/7, no stray change** | 1.0–1.9 s | First run said 6/7: the eval's weekends-only check was stale (since the timer-days merge, the Kid preset's every-day 30 min is narrowed to Mon–Fri, so there are two Instagram timers). The model's answer was right; the check now allows it. |
| `eval:supervisor` (4 conversations) | **4/4** | 1.1–1.6 s | the model alone also gets all four |
| `eval:caption` (7 captions) | **7/7** | avg 1.6 s, max 2.3 s | First run 6/7: the model flagged "Class 7C at DPS Vasant Kunj" but its rewrite paraphrased it and kept "Class 7C". **Fixed in code** (see below). |
| `eval:meme` (10 texts) | **10/10** | avg 0.9 s, max 1.3 s | 3 cases unlike the prompt's examples added, so the score isn't the model repeating them. The safe "Stop calling people ugly" is flagged by the keyword filter and not by the model. |
| `eval:reality` (4 pages) | **3/4** | avg 3.1 s, max **7.6 s** (the five-pattern checkout) | Misses insult-style confirmshaming ("Maybe later, I'm fine looking like a noob"); catches guilt-style ("No thanks, I don't like saving money"). Was 2/4 before the prompt fix below. |

**Fixes from these runs**
- **Caption rewrite (code):** after removing the flagged spans from the model's rewrite, if a word with a digit from any span (7C, 4B, a roll or flat number) is still there, the rewrite restarts from the caption with every span removed. A rewrite that keeps a whole span still only loses that span ("At the mall right now, [removed] 😊"). Three route tests, written first.
- **Reality Lens prompt:** confirmshaming is defined by its effect (the "no" option makes you feel silly or guilty), and the example now includes a confirmshaming finding, with wording that is in no eval page. Two stronger variants (a list of decline words; "or calls you a name") did not help, and one made hidden costs worse, so they were dropped.
- **For the sandbox shop page (Lane A, 6.4):** write the decline link guilt-style, like "No thanks, I don't like saving money", which the model catches. Expect about 7 s for a page with all five patterns (the timeout is 15 s), so show a "checking…" state.

### qwen2.5:3b, report only (decision: 7b stays the default)

| Eval | 3b | 7b |
|---|---|---|
| Rule Bar | 5/7: fails "Block Instagram after 9 PM" and **the demo sentence** "Give 45 minutes of Instagram on weekends only" · max 0.9 s | 7/7 · max 1.9 s |
| Supervisor | 4/4 · max 0.7 s | 4/4 · max 1.6 s |
| Caption | 6/7 (keeps a location) · avg 0.7 s | 7/7 · avg 1.6 s |
| Meme | 9/10 (calls "this homework is literally killing me" self-harm) · avg 0.4 s | 10/10 · avg 0.9 s |
| Reality Lens | 3/4 (misses guilt-style confirmshaming, catches the insult one) · avg 2.0 s | 3/4 · avg 3.1 s |

3b is about twice as fast but fails the demo sentence, so it is a fallback only for a laptop where 7b goes over 3 s.
