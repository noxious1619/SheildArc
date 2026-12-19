# Task 7.1 · Backend-side resilience drills (Lane B)

Results to move into `docs/plans/03-tamper-drills.md` under "Resilience drills" once Task 3.2 creates that file
(it's Lane A's file; creating it here would collide with Lokesh's branch).

**Run on:** Dishant's laptop, 19 Dec 2026, `main` @ e8f4f0d. Throwaway SQLite databases only.
**Script:** `SHIELDARC_PIN=<test PIN> node docs/plans/drills/backend-drills.mjs` (needs port 4000 free; ~70 s).

**What it does not cover.** These drills stop at the backend and the dashboard. The extension half of every drill
(blocks, timers, blur and the self-harm shield keep working with the backend down, the alert queue, Chrome restart,
Wi-Fi off, the clock change) is the joint drill on the demo laptop. Ollama was not running, so the "model server" is a
**stub** HTTP server that answers `/v1/models` and `/v1/chat/completions` like Ollama, on its own port (the real
Ollama port 11434 is never touched). The real-Ollama version of drill 3 is still to do.

## Results: 22/22 PASS, twice

| # | Drill | Result |
|---|---|---|
| 1 | **Backend hard-killed** (`TerminateProcess`, no cleanup) during a burst of usage updates and alerts over WS (~30 updates and 3 alerts in 400 ms) | PASS |
| | Restarts on the same database | API answering in 0.68 s after spawn |
| | Policy survives (same version, same values) | PASS, v2 |
| | Usage survives: never less than the last acknowledged write, never more than was sent | 127 s (checkpoint 100, last sent 133 / 131) |
| | Tamper ledger still verifies | PASS, 5 entries |
| | SQLite `PRAGMA integrity_check` after all the kills | `ok` |
| | Old PIN token refused (tokens live in memory) | 401; the dashboard sends the parent to the PIN screen |
| | **Queued alert keeps the time it happened** (Review Focus #1): sent after restart with `queuedAt` = a moment the backend was down | `at` = `queuedAt` exactly, in the broadcast and in `GET /api/alerts` |
| 2 | **Second backend started on a taken port** | exits 1 with `EADDRINUSE`; the first keeps serving |
| 3 | **Model server down at start** | `aiEngineOnline` false |
| | Model server started | true after 14.4 s (limit 15 s + 2 s check); the dashboard gets a `system` message |
| | Supervisor through the model server | 200 |
| | **Model server killed** | the next AI call fails fast: 503 "Local AI Engine Offline" in 4 ms |
| | `aiEngineOnline` goes false | 14.97 s / 14.99 s (limit 15 s + 2 s check); the dashboard gets a `system` message |
| | **Model server restarted** | recovers in 15.0 s, **same backend PID** (no backend restart); Supervisor 200 again |
| | No request left the laptop (`egressCount`) | 0 |

## Drill 3 with the real Ollama (19 Dec, qwen2.5:7b)

`SHIELDARC_PIN=<test PIN> node docs/plans/drills/ollama-restart-watch.mjs .` starts a backend on a throwaway database and
watches while a person quits Ollama from the tray and starts it again from the Start menu.

| | Before the fix | After the fix |
|---|---|---|
| Ollama quit → next AI call | 503 "Local AI Engine Offline" in 8 ms | 503 in 9 ms |
| Ollama quit → `aiEngineOnline` false | 4.2 s | 14.8 s (depends where in the 15 s cycle it falls) |
| Ollama back → `aiEngineOnline` true | 8.7 s | 8.9 s |
| **First Supervisor call after that** | ❌ **504 timeout after 8 s** | ✅ **200 in 1.1 s** |
| Backend restarted? | no, same PID | no, same PID |

**What was wrong:** the health check set the engine online as soon as `/v1/models` answered, and only then started the
warm-up. After an Ollama restart the 7b model takes about 9 s to load into GPU memory, so the dashboard said "online"
while every AI call in that window timed out. **Fix** (`apps/backend/src/llm/health.ts`): coming back runs the warm-up
first, and the flag turns true only when the model has answered. A failed warm-up stays offline and is retried on the
next check. Two tests in `test/llmHealth.test.ts`, written first.

## Dashboard while the backend is down (manual, in-app browser, live dashboard dev server)

- The Control Room header chip went from **Backend connected** to **Backend offline** within 5 s of the kill; the page
  kept the last-known state (Kid Mode, policy v1).
- Rule Bar Preview with the backend down: **"Cannot reach the backend. Is it running?"**, no crash.
- Backend restarted: chip back to **Backend connected** in 2.5 s, **no page reload**.
- The next PIN-protected action (stale token → 401) sends the parent to `/unlock?next=/`.
- Console: only refused connections while the backend was down (the WebSocket retries back off) and the one
  deliberate 401. No uncaught exceptions.

## Still to do (joint, on the demo laptop)
- [ ] Extension half of "backend killed": blocks, timers, blur and self-harm keep working; alerts queue and flush with their original times.
- [ ] Drill 3 with the real Ollama on **Lokesh's laptop** (`ollama-restart-watch.mjs`). Done on Dishant's, above.
- [ ] Chrome restarted while locked; Wi-Fi off for the whole run; clock 20:59 → 21:01.
