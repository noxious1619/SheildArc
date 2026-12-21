# ShieldArc tamper and resilience drills

Run on the **demo laptop** (Lokesh's), in the guided session. Each drill has an expected result from the code as it
is; write the measured result and the date in the box. If a result differs, stop and write down why before changing
anything (thresholds are in `apps/backend/src/tamper.ts`).

## Setup for the tamper drills (Task 3.2)

- Backend running (`npm run dev`), dashboard open at `http://localhost:3000`, extension loaded from `apps/extension/dist`.
- Lock applied from an admin PowerShell: `scripts\windows\lock.ps1`, then `verify.ps1 -Expect Locked` → exit 0, Chrome restarted.
- Dev Mode **off** and no graceful pause active (dashboard system chips), unless a drill says otherwise.
- After the last drill: `scripts\windows\unlock.ps1` straight away, then `verify.ps1 -Expect Unlocked` (D19).

**How the monitor decides** (backend, every 5 s): "Extension Tampered" fires once when Chrome is running **and** the
last heartbeat is older than 35 s (20 s in judge demo mode) **and** no graceful pause **and** Dev Mode is off. The
extension sends a heartbeat every 10 s. After sleep or Chrome starting again, the clock restarts from that moment.
Policies are read every 15 s; "Browser policy removed" fires when they go from locked to unlocked outside a graceful pause
and with Dev Mode off. So after an extension removal the alert lands **25–40 s** later (judge mode 10–25 s).

| Drill | Steps | Expected | Result |
|---|---|---|---|
| **A. Extension removed** | Locked. Right-click the ShieldArc toolbar icon → "Remove from Chrome" (`chrome://extensions` itself is blocked). Start a stopwatch. | "Extension Tampered" `critical` on the dashboard within 40 s (judge mode 25 s), and a ledger entry. Verify Chain still passes. | PASS, `critical` "Extension Tampered" (Lokesh, 21 Dec; time not in the report) |
| **B. Chrome closed normally** | Extension loaded again. Close every Chrome window and wait until no `chrome.exe` is left (Task Manager), then 60 s. | No alert (`chromeRunning: false`). Starting Chrome again: no alert either. | PASS (21 Dec): closed 18:11:19, reopened 18:13:56, no alert |
| **C. Laptop sleeps 1 min** | Chrome open. Start → Sleep, wait 1 min, wake. | No alert: the heartbeat resumes within about 10 s of waking. If one fires, write down the times and raise the threshold in a follow-up PR. | Not run (21 Dec, skipped) |
| **D. Dev Mode on** | Dashboard → Dev Mode on. Remove the extension, wait 60 s. Then Dev Mode off. | No alert while Dev Mode is on. After turning it off, the alert fires within 40 s if the extension is still missing. | PASS (21 Dec) once Edge was closed: critical "Extension Tampered" at 18:47:26, none while Dev Mode was on. **Gap:** a ShieldArc loaded in Edge kept heartbeating, so removing Chrome's copy raised nothing until Edge was closed. Heartbeats should say which browser sent them |
| **E. Policy key deleted by hand** | Admin `regedit` → delete `HKLM\SOFTWARE\Policies\Google\Chrome\URLBlocklist` (no `unlock.ps1`). | "Browser policy removed" `critical` within 15 s; `policyLocked: false`. Run `lock.ps1` again afterwards. | PASS (21 Dec): critical "Browser policy removed" at 18:26:15 (and again at 18:29:30 on a second manual edit). `lock.ps1` again → verify 6/6 |
| **F. Chrome in the background, no windows** | Chrome settings → "Continue running background apps" on. Close every window; `chrome.exe` keeps running. Wait 2 min. | No alert: the offscreen document keeps the heartbeat going. If one fires, the offscreen document isn't surviving; write it down for a fix. | PASS (21 Dec), no alert, but Chrome did not stay in the background: no extension asks for the `background` permission, so it exited like Drill B |
| **3.1 checks** | After `lock.ps1` and a Chrome restart. | Incognito greyed out, Guest gone, `chrome://extensions` blocked, Edge opens nothing, SafeSearch locked, `policyLocked: true` within 15 s. `unlock.ps1` with the PIN: no tamper alert (graceful pause). | PASS (21 Dec): Incognito greyed out, Guest gone, `chrome://extensions` blocked, Edge blocks every page (also InPrivate and guest), `ForceGoogleSafeSearch = 1`, `policyLocked: true`. `unlock.ps1` with the PIN: only an info "Graceful pause" alert, verify Unlocked, registry keys gone |

**Phase 3 gate:** drills A–E pass on the demo laptop.

## Resilience drills (Task 7.1)

### Joint, on the demo laptop (to do)

- [ ] **Backend killed** (`Ctrl+C`) mid-scenario: blocks, timers, blur and the self-harm shield keep working; Supervisor and the Rule Bar show "Local AI Engine Offline"; on restart the queued alerts appear with their original times.
- [ ] **Ollama killed, real model, Lokesh's laptop:** `node docs/plans/drills/ollama-restart-watch.mjs .` (done on Dishant's laptop, below).
- [x] **Chrome restarted while locked:** no tamper alert; policy and usage intact. *(21 Dec: no alert, `policyLocked` true, time-up block held.)*
- [ ] **Wi-Fi off (Airplane Mode) for the whole run:** every scenario passes.
- [ ] **Clock 20:59 → 21:01** (Windows time, admin): bedtime starts within 1 min.

### Backend side (Lane B, Dishant)

*Moved here from `docs/plans/drills/backend-drills-results.md` (Task 3.2), unchanged.*


**Run on:** Dishant's laptop, 19 Dec 2026, `main` @ e8f4f0d. Throwaway SQLite databases only.
**Script:** `SHIELDARC_PIN=<test PIN> node docs/plans/drills/backend-drills.mjs` (needs port 4000 free; ~70 s).

**What it does not cover.** These drills stop at the backend and the dashboard. The extension half of every drill
(blocks, timers, blur and the self-harm shield keep working with the backend down, the alert queue, Chrome restart,
Wi-Fi off, the clock change) is the joint drill on the demo laptop. Ollama was not running, so the "model server" is a
**stub** HTTP server that answers `/v1/models` and `/v1/chat/completions` like Ollama, on its own port (the real
Ollama port 11434 is never touched). The real-Ollama version of drill 3 is still to do.

### Results: 22/22 PASS, twice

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

### Drill 3 with the real Ollama (19 Dec, qwen2.5:7b)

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

### Dashboard while the backend is down (manual, in-app browser, live dashboard dev server)

- The Control Room header chip went from **Backend connected** to **Backend offline** within 5 s of the kill; the page
  kept the last-known state (Kid Mode, policy v1).
- Rule Bar Preview with the backend down: **"Cannot reach the backend. Is it running?"**, no crash.
- Backend restarted: chip back to **Backend connected** in 2.5 s, **no page reload**.
- The next PIN-protected action (stale token → 401) sends the parent to `/unlock?next=/`.
- Console: only refused connections while the backend was down (the WebSocket retries back off) and the one
  deliberate 401. No uncaught exceptions.

### Still to do (joint, on the demo laptop)
- [ ] Extension half of "backend killed": blocks, timers, blur and self-harm keep working; alerts queue and flush with their original times.
- [ ] Drill 3 with the real Ollama on **Lokesh's laptop** (`ollama-restart-watch.mjs`). Done on Dishant's, above.
- [ ] Chrome restarted while locked; Wi-Fi off for the whole run; clock 20:59 → 21:01.
