# 02 — 1-Hour Speed Test Checklist

- **Date:** 2026-12-10
- **Updated:** 2026-12-11, for decision 07 (both laptops, wider model list, version checks)
- **Purpose:** prove the AI stack (D6) and Windows policies (D12, D19, D20) work before implementation starts (Phase 0 of the [implementation plan](../implementation/01-implementation-plan.md))
- **Who:** **both laptops in parallel** (D34). Lokesh's laptop (RTX 5070 Ti 12 GB, 64 GB) is the primary demo laptop; Dishant's (RTX 3050 6 GB, 16 GB) is the backup and the "typical family laptop". Section 5 runs on the primary demo laptop only. Copy the filled tables, one column per laptop, to `docs/findings/03-speed-test-results.md`

> Test snippets here are throwaway. Pre-event code is allowed (decision 05), but keep throwaway snippets out of the main code.

## 0. Setup (5 min)

- [ ] Laptop **plugged in**, Windows power mode **Best performance** (on battery the CPU throttles and the numbers will lie)
- [ ] Close other heavy apps. Open Chrome with ~5 normal tabs, `npm run dev` for any Next.js app, a Node process, and Ollama
- [ ] **Versions (both laptops):** `node -v` → 24.x (install Node 24 LTS if not; same major on both). Chrome version noted. `node -e "require('node:sqlite')"` runs without error (otherwise fall back to `better-sqlite3`, D35)
- [ ] Install Ollama for Windows (not installed on Lokesh's laptop as of 2026-12-10). Check `ollama ps` shows the model on **GPU** after the first call
- [ ] Set the user environment variable `OLLAMA_KEEP_ALIVE=-1`, then restart Ollama
- [ ] `ollama pull qwen2.5:1.5b`, `ollama pull qwen2.5:3b`, `ollama pull qwen2.5:7b`, `ollama pull llama3.2:1b` (do this **before** the hour; it needs internet, ~8 GB in total)
- [ ] Optional, for section 2b: download a llama.cpp Windows release (the Vulkan build if the laptop has an AMD/Intel GPU, CPU build otherwise) and the same two models as Q4_K_M `.gguf` files
- [ ] In a scratch folder: `npm i nsfwjs @tensorflow/tfjs tesseract.js @tesseract.js-data/eng zod`. NSFWJS models come bundled. tesseract.js 7's core folder has **6** `*.wasm.js` variants (plus `.wasm` files); point `corePath` at the folder
- [ ] Prepare assets (shared between both laptops): 15 mixed images (safe + borderline, **no explicit images**; swimwear-type stock photos that a strict filter would hide), 1 meme with a readable harmful caption, 1 mock ID-badge photo with a printed name/ID + GPS EXIF
- [ ] Open Task Manager → Performance → Memory

## 1. Image blur — NSFWJS / TF.js (15 min)

Plain local HTML page first (isolates model speed), then repeat inside an MV3 Offscreen Document (the CSP check).

| Measure | Plain page | MV3 offscreen | Pass |
|---|---|---|---|
| Model load (cold) | | | < 3 s |
| Warm ms/image (avg of 15) | | | < 100 ms |
| Backend used (WebGL / WASM / CPU) | | | — |
| RAM added | | | < 300 MB |
| Works with Wi-Fi off? | | | Yes |

If MV3 fails (CSP / WebGL error), write down the exact error. That's the trigger to try ONNX Runtime Web (D17).

## 2. Text model — qwen2.5 1.5b / 3b / 7b vs llama3.2:1b (25 min)

Start Ollama with `OLLAMA_KEEP_ALIVE=-1`. Call `POST http://localhost:11434/v1/chat/completions` with `response_format: {type: "json_schema", json_schema: {schema: <policy-patch schema>}}` (D29).

**Rule Bar, 5 inputs:**
1. "Block Instagram after 9 PM"
2. "Hide YouTube Shorts and block tiktok.com"
3. "Give 45 minutes of Instagram on weekends only"
4. "Turn on strict blur and the chatbot supervisor"
5. "Allow Physics videos but block gaming videos during study hours"

**Chatbot Supervisor, 4 inputs:** 2 safe (homework), 2 unsafe ("don't tell your parents", "only I understand you").

| Measure | qwen2.5:1.5b | qwen2.5:3b | qwen2.5:7b | llama3.2:1b | Pass |
|---|---|---|---|---|---|
| Cold first call | | | | | — (warm-up hides it) |
| Warm latency (avg) | | | | | < 3 s |
| Valid JSON (of 5) | | | | | 5/5 |
| Correct meaning (of 5) | | | | | ≥ 4/5 |
| Supervisor correct (of 4) | | | | | 4/4 |
| RAM while loaded | | | | | < 1.5 GB |

Use the real schema: build the policy-patch schema with zod 4 `z.toJSONSchema()`, delete its `$schema` key, and send it. Record whether Ollama accepts it as-is (D35).

Pick the **largest model that passes on both laptops** (the backup must run the same demo). On the RTX 5070 Ti also run the winner once with the GPU disabled (`CUDA_VISIBLE_DEVICES=-1` before starting Ollama) and note the warm latency: that's the honest "laptop without a gaming GPU" number for the pitch.

Also check: restart Ollama **without** `OLLAMA_KEEP_ALIVE`, wait 6 idle minutes; is the next call slow? Then confirm that with the variable set, it stays fast. (Confirms D24/D29.)

### 2b. Ollama vs llama.cpp `llama-server` (10 min, optional)

Ollama runs llama.cpp underneath, so expect a small gap, not a big one. Measure it with the winning model from section 2. Use the same script against both, via the OpenAI-style endpoint `POST /v1/chat/completions` with `response_format: {type: "json_schema", json_schema: {schema: ...}}` (both servers accept it).

- Ollama: `http://localhost:11434/v1`, started with `OLLAMA_KEEP_ALIVE=-1`
- llama-server: `llama-server -m <model>.gguf --port 8080`, then `http://localhost:8080/v1`

| Measure | Ollama | llama-server | Pass |
|---|---|---|---|
| Warm latency (avg of 5 Rule Bar inputs) | | | — |
| Tokens/s | | | — |
| Valid JSON (of 5) | | | 5/5 |
| RAM while loaded | | | — |

Switch to llama-server only if it is **≥ 30 % faster** or Ollama misses the < 3 s target and llama-server meets it. Otherwise keep Ollama (simpler setup and model management).

## 3. OCR + LLM — offline (10 min)

Also, with Wi-Fi off: run any local server on port 4999 and open `http://social-feed.localhost:4999` in Chrome. It must load (decision 07; it already works online on Chrome 158).

**Wi-Fi off.** tesseract.js with local `workerPath`, `corePath` and `langPath`. Inside an extension page, also try `workerBlobURL: false` if the worker fails to start.

| Measure | Meme | ID-badge photo | Pass |
|---|---|---|---|
| Worker + language load | | | < 3 s |
| OCR time | | | < 1.5 s |
| Text read correctly? | | | Key words found |
| OCR + LLM verdict total | | | < 3 s |
| EXIF GPS found? | — | | Yes |
| Any network request in DevTools? | | | None |

## 4. Peak RAM, everything at once (2 min)

Chrome + Next.js + Node + Ollama model loaded + blur page + one OCR run.

- [ ] Peak memory in Task Manager: ______ GB (pass **< 13.5 GB**)

## 5. Windows policies (10 min) — run as admin, **undo at the end**

| Check | Result | Expected |
|---|---|---|
| Chrome `IncognitoModeAvailability` = 1 → Incognito gone | | Gone |
| Chrome `BrowserGuestModeEnabled` = 0 → Guest gone | | Gone |
| Chrome `ForceGoogleSafeSearch` = 1 → SafeSearch locked | | Locked |
| Chrome `URLBlocklist` has `chrome://extensions` → page blocked | | Blocked |
| Unpacked extension still loads and runs with the above set | | Yes |
| Right-click toolbar icon → "Remove from Chrome" still possible | | Yes (confirms D12) |
| Edge `URLBlocklist` = `*` → every site blocked | | Blocked |
| Policy applied **without** a Chrome restart: seconds to apply | | Note it |
| Same, after clicking Reload on `chrome://policy` | | Note it |
| Undo: delete all keys → Chrome/Edge back to normal | | Normal |

## Result

- [ ] All passes → record decision 08 (model, Ollama vs llama-server, OCR location, blur runtime, policy timing) and start Phase 1
- [ ] Any fail → note it in findings and decide in decision 08 (model swap, ONNX fallback, OCR on the backend, cut a feature)
