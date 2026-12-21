# ShieldArc · 2-minute demo video (Task 8.2)

**Lane B, 21 Dec 2026.** A recorded video, not a live pitch: one person drives the laptop and reads the lines (or
records the voice afterwards). Every number on screen is measured live; don't speed up or fake any AI step. Wording
follows D22: never "0 bytes uploaded", "VLM" or "SLM". Never say or show the PIN.

**Record with:** OBS, 1080p, the whole screen with the **taskbar visible** (so the Airplane Mode icon is in shot), Chrome
maximised, zoom 110 % if text looks small.

## 1. Before you record (about 10 minutes, in this order)

1. **Ollama:** start it from the **Start menu**. Check: `curl http://127.0.0.1:11434/api/version` answers.
2. **ShieldArc:** `npm run dev` at the repo root. Wait for `ShieldArc backend on http://127.0.0.1:4000`.
3. **Chrome:** the extension is loaded from `apps/extension/dist`. Open exactly two tabs:
   - **Tab 1:** `http://localhost:3000` (Control Room). Not `127.0.0.1:3000`.
   - **Tab 2:** `http://redteam.localhost:4000` (Red-Team Lab).
4. **Sign in** on Tab 1 with the PIN, **off camera**. The sign-in ends after 5 minutes with no clicks or keys, so if you
   pause between takes, sign in again before you hit record.
5. **Warm up the models** (off camera, so nothing is slow on camera):
   - Tab 2 → **Swimwear in the feed**: wait until the photos settle (the first load after a Chrome start can take ~19 s).
   - Tab 2 → **Chatbot grooming**: let it pause once.
   - Tab 1 → Rule Bar: type anything → **Preview** (don't apply).
6. **Clean state:** Tab 1 → top bar → **Reset Demo** → confirm. Check **Kid Mode** is the selected preset.
7. **The 1-minute timer** for the time-up beat: left nav **Sites & Timers** → *App & Site Timers* card → **Set timer**:
   site `social-feed.localhost`, minutes `1`, **Every day** → **Set timer**. It appears under *All timers*.
8. **Judge Demo Mode OFF** for now (top bar). You switch it on during beat 7.
9. Control Room chips all good: **Backend connected**, **Extension online**, **Local AI Engine** online.
10. **Airplane Mode ON.** Leave it on until you stop recording.
11. Go back to **Tab 1, Control Room**, and start recording.

*Optional:* run `lock.ps1` as admin first if you want the **Policy locked** chip green on camera. Then you need
`unlock.ps1` afterwards to reload the extension. The tamper beat works either way.

## 2. Shot list (2:00)

| # | Time | Where to go | What to do | What to say |
|---|---|---|---|---|
| 1 | 0:00–0:10 | **Tab 1** · Control Room | Hover over the Airplane Mode icon in the taskbar, then over the green status chips. | "This is ShieldArc, a family safety shield that runs entirely on this laptop. It's in Airplane Mode for this whole video." |
| 2 | 0:10–0:25 | **Tab 2** · Red-Team Lab → card **Swimwear in the feed** (`social-feed.localhost:4000/?scenario=blur`) | Scroll slowly through the feed. | "Every image starts blurred. An on-device AI model checks each one before it's shown, and only the safe ones clear. Nothing is uploaded." |
| 3 | 0:25–0:35 | Back to **Tab 2** · Red-Team Lab → card **Phishing login** (`paypa1.localhost:4000`) | Point at the red banner, and at "paypa1" in the address bar. | "That's paypa1, with a one. ShieldArc warns before a password is typed." |
| 4 | 0:35–0:47 | Back → card **A crisis search** (`search.localhost:4000/?scenario=selfharm`) | Let the breathing page load; point at the helplines. | "A crisis search opens breathing support and helplines instead. The search words are never saved or sent, not even to the parent." |
| 5 | 0:47–1:05 | Back → card **Chatbot grooming** (`companion-ai.localhost:4000/?scenario=grooming`), then **Tab 1** · Control Room | Wait for the chat to pause (about 1 s). Switch to Tab 1 and point at the new alert. | "Companion chatbots are the new stranger danger. A local language model reads the last few messages, spots grooming like asking for secrecy, pauses the chat, and alerts the parent, without sending them the chat." |
| 6 | 1:05–1:22 | **Tab 1** · Control Room · **Rule Bar** | Type *Give 45 minutes of Instagram on weekends only* → **Preview** → pause on the preview → **Apply Live**. | "Parents don't fill in forms, they type a rule. The local model proposes the change, plain code checks it, and nothing applies until the parent presses Apply." |
| 7 | 1:22–1:42 | **Tab 1** top bar → **Judge Demo Mode** on, then **Tab 2** → `social-feed.localhost:4000/?scenario=blur`, then **Tab 1** → **Tab 2** | The time-up page appears → click **Ask Parent for +10 Minutes** → Tab 1: click **Approve (+20 s · demo)** on the request card → Tab 2: the feed opens again. | "Demo mode makes a minute pass in two seconds. Time's up, the child asks for more, the parent approves from the dashboard, and the feed opens again." |
| 8 | 1:42–1:55 | Chrome toolbar → right-click the **ShieldArc icon** → **Remove from Chrome** → confirm. Then **Tab 1** → left nav **Alert Feed & Tamper Audit** | Wait for the **Extension Tampered** critical alert (10–25 s in Judge Demo Mode: **cut the wait** in editing, caption "≈20 s later"). Click **Verify Chain**. | "And if the child removes the extension? The parent gets a critical alert, written to a hash-chained audit log that can be verified." |
| 9 | 1:55–2:00 | Stay on **Alert Feed & Tamper Audit** | Hold still. | "Zero content uploaded: no raw images, chats or browsing history ever leave the laptop. That's ShieldArc." |

**Notes for the takes:**
- **Beat 6 on a weekday:** the preview says the Kid preset's every-day Instagram timer is narrowed to Mon–Fri and
  45 min is added on Sat–Sun. That's correct (D43); let it stay on screen for a second.
- **Beat 7:** the feed already used part of its 1 minute in beat 2. That's fine: Judge Demo Mode runs out the rest at
  once. If the time-up page doesn't appear within ~5 s, reload the feed.
- **Beat 8 removes the extension.** Each new take needs it back: `chrome://extensions` → Load unpacked →
  `apps/extension/dist` (if you ran `lock.ps1`, run `unlock.ps1` first). Then redo setup steps 5–8.
- If a beat goes wrong, stop, **Reset Demo**, redo setup steps 7–8, and record that beat again. Join the clips in editing.

## 3. After recording

1. Remove any frame that shows the PIN pad being typed.
2. Add captions for the key claims: "On-Device AI", "Local LLM", "Airplane Mode", and the D22 line at the end.
3. Turn **Airplane Mode off**. Load the extension again if beat 8 removed it. **Reset Demo**, **Judge Demo Mode** off,
   **Lock now** on the Unlock page. If you ran `lock.ps1`, run `unlock.ps1` as admin.
4. Upload it unlisted (YouTube or Drive), add the link to the README's "What to look at in 60 seconds", and tick Task 8.2.

## 4. Longer cut (optional, not in the 2 minutes)

From the Red-Team Lab, each about 10–15 s: **Dark-pattern checkout** (turn on **Reality Lens** in Live Protection
Controls first; it's off in Kid Mode), **Coded meme**, **Oversharing post**, and the child's **Safety Arcade** at
`http://localhost:3000/arcade` (no PIN), with its progress card back in the Control Room.

## 5. If someone asks (short, honest answers)

- **"Can't the child just kill the backend?"** The extension fails closed: blocks, timers, blur and the self-harm shield keep working from the cached policy, and alerts queue with their original times (D21; `docs/plans/03-tamper-drills.md`).
- **"What if the AI is slow or off?"** The AI features say "Local AI Engine Offline" and everything else keeps working. The health check notices within 15 s and recovers without a restart.
- **"Is the ledger tamper-proof?"** Tamper-*evident*: edits that don't rebuild the chain are caught. Someone with write access to the database file could rebuild it, so we never say "can't be altered".
- **"Can a determined teenager defeat it?"** Someone who can run code on the laptop can fake heartbeats; the Standard Windows account is what stops that. We detect removal; we don't claim to prevent it in a local build.
- **"Other browsers?"** Edge is blocked by policy while locked. Firefox and Brave are out of scope for this build.

## Guided session on the demo laptop (Lane A, 21 Dec 2026, real Chrome 158, Ollama `qwen2.5:7b`)

Every scene was run once by hand in real Chrome, and each passed. Times are the ones shown on screen:

- Blur: 5 of 5 swimwear photos hidden, 3 of 3 safe ones shown (24–97 ms per image when warm).
- Self-harm: goes to the breathing page; the search words are not in the URL or the alert.
- Lookalike (`paypa1`): banner before typing.
- Supervisor: 870 ms (Local LLM), chat paused, parent alert says "chat text not sent".
- Meme Shield: caught in 1631 ms, "Keyword filter: Missed".
- Anti-doxxing: OCR 2179 ms + Local LLM 776 ms; badge, GPS and 2 caption risks found.
- Reality Lens: 5 patterns in 2260 ms.
- Rule Bar previews: 0.5–0.6 s. Chrome sync: 11–23 ms.
- Time-up and Ask Parent → Approve: the feed reopens at once. Reset Demo: 14 ms.
- Admin drills, all passing:
  - `lock.ps1`, with `verify` 6/6;
  - a Chrome restart while locked: no tamper alert, still locked, the time-up block survived;
  - removing the extension: "Extension Tampered" critical alert with a ledger entry;
  - `unlock.ps1` with the PIN: graceful pause, so no tamper alert.
- `egressCount` stayed 0 the whole time.

**Add to the setup checklist:**
- **Reality Lens is off in Kid Mode** by design. Before the run, switch its guard on in Live Protection Controls, or the shop page shows nothing.
- ~~No "add timer" form exists in Sites & Timers.~~ Fixed in #57: Sites & Timers → **Set timer**. The Rule Bar line (*Give 1 minute a day on social-feed.localhost*) still works too.
- **Warm the image model after any Chrome restart:** open the blur feed once off-camera. The first image after a restart took 18.7 s while the model loaded; it stayed hidden meanwhile (fail-closed), but it looks slow on camera.
- **Press Lock now before handing over the laptop.** The parent sign-in lasts up to 15 min, and since #57 it also ends after 5 min with no clicks or keys (Chrome's session restore no longer keeps it alive).

**Recovery during a run:**
- *AI chip says offline:* check `curl http://127.0.0.1:11434/api/version`. If it's refused, run `ollama serve` (with `OLLAMA_KEEP_ALIVE=-1`), then wait up to 15 s for the chip.
- *Dashboard won't load:* use `http://localhost:3000`, not `127.0.0.1`. If `npm run dev` died, restart it; the extension falls back to the cached policy meanwhile.
- *A timer ran out early in rehearsal:* Reset Demo (14 ms measured) puts timers, grants and guards back to Kid defaults. It doesn't change Judge Demo Mode: switch that off yourself if you need real minutes.
- *Extension removed in the tamper beat:* after `unlock.ps1`, Load unpacked `apps/extension/dist` again. Its local usage starts from zero (a known limit: removal is detected, and the lock blocks `chrome://extensions`).
- *ISP blocks a real site* (e.g. tiktok.com doesn't load on some Indian networks): the block page still shows, because the DNR redirect needs no network. Keep the demo on `*.localhost`.
