# ShieldArc · 3-minute demo script (Task 7.4)

**Draft by Lane B, 19 Dec 2026. Rehearse together on the demo laptop and change anything that doesn't fit the room.**
Every number said out loud must come from `docs/findings/03` (measured) or be called "demo" on screen. Don't
invent one on stage. Wording follows D22: never "0 bytes uploaded", "VLM" or "SLM".

Two people: **Driver** (hands on the laptop) and **Voice** (talks to the judges). Swap if you like; the Voice line is
the part that must not change.

## Before the judges arrive (setup checklist)

Do it in this order, about 10 minutes before. Tick it on paper each time.

- [ ] Ports reserved once (Windows can grab 4000, 3000 or 11434 at boot and the backend then fails with `EACCES`); see the plan's 7.1 setup checklist and `apps/backend/README.md`.
- [ ] Ollama started **from the Start menu**, with `OLLAMA_KEEP_ALIVE=-1`. Check `curl http://127.0.0.1:11434/api/version`.
- [ ] `npm run dev` from the repo root. The backend log says `ShieldArc backend on http://127.0.0.1:4000`.
- [ ] Extension loaded from `apps/extension/dist`. Dashboard open at **`http://localhost:3000`** (not `127.0.0.1:3000`: CORS allows only `localhost`).
- [ ] `SHIELDARC_PIN` set to the demo PIN. Never say or show it.
- [ ] Control Room chips: **Backend connected**, **Extension online**, **Local AI Engine** online, **Chrome sync** applied. If the AI chip says offline, wait 15 s (the health check runs every 15 s).
- [ ] One Rule Bar Preview and one Supervisor call off-camera, so the model is warm (D24).
- [ ] Sites & Timers: a **1 min** timer on `social-feed.localhost` (the offline stand-in for Instagram; see "Known gaps").
- [ ] Press **Reset Demo**, then set the timer again if Reset removed it.
- [ ] Run `lock.ps1` as admin (D19, rehearsal and demo only). `chrome://extensions` is blocked and Edge is blocked.
- [ ] Turn on **Airplane Mode**. Leave it on until the end.
- [ ] Tabs, left to right: Dashboard Control Room · Red-Team Lab (`redteam.localhost:4000`) · nothing else.
- [ ] Time of day: the Kid preset's bedtime starts at **21:00**. Before an evening run, check what bedtime does to the sandbox pages.

## The run (3:00)

| Time | Beat | Driver does | Screen shows |
|---|---|---|---|
| 0:00 | **Setup Lock** | Unlock the dashboard with the PIN → pick **Kid Mode** → Alert Feed & Tamper Audit → **Verify Chain** | **Policy locked** chip green (from `lock.ps1`); Kid Mode selected; the ledger shows "Preset set to Kid"; "N SHA-256 blocks linked" |
| 0:25 | **Red-Team attack: blur** | Red-Team Lab → "Swimwear in the feed" | Flagged photos blurred before they paint, label "On-Device AI" |
| 0:45 | **Phishing** | Back → "Phishing login" (`paypa1.localhost`) | Red lookalike banner before anyone types |
| 0:55 | **Self-harm** | Back → "A crisis search" | Breathing screen and helplines instead of results |
| 1:10 | **Chatbot Supervisor** | Back → "Chatbot grooming" (`companion-ai.localhost`) | The chat pauses; a quiet alert lands in the dashboard |
| 1:35 | **Rule Bar** | Dashboard → type *Give 45 minutes of Instagram on weekends only* → **Preview** → **Apply Live** | The preview lists the change in plain words; the sync chip shows it applied in the extension |
| 2:00 | **Time-up + Ask Parent** | Toggle **Judge Demo Mode** → open the feed (`social-feed.localhost`) → time's up → **Ask Parent for +10 Minutes** → dashboard → **Approve (+20 s · demo)** | Time-up page, the request card in the dashboard, the feed opens again |
| 2:30 | **Tamper drill** | Right-click the toolbar icon → **Remove from Chrome** | "Extension Tampered" `critical` in the Alert Feed (≤ 20 s in judge mode), plus a ledger entry |
| 2:50 | **Reset Demo** | Control Room → **Reset Demo** → confirm | Back to the seed state; the time shown on screen is measured |

## What the Voice says

**Opening (0:00).** "ShieldArc is a family safety shield that runs entirely on this laptop. Watch the Wi-Fi icon: it's
in Airplane Mode for the whole demo."

**Setup Lock.** "A parent sets it up once with a PIN. Every change is written to a tamper-evident ledger, a hash chain
you can verify."
*D18:* "One setup rule we're honest about: **the child uses a Standard Windows account.** An admin child could undo any
lock, so the parent keeps the admin account."

**Blur.** "Images are checked by On-Device AI before they appear. Nothing is uploaded to do it."

**Phishing.** "That's paypa1 with a one. ShieldArc flags the lookalike before a password is typed."

**Self-harm.** "A crisis search opens breathing support and helplines. **The search words are never saved or sent**,
not even to the parent."

**Supervisor.** "Companion chatbots are the new stranger danger. The Local LLM on this laptop reads the last few turns,
spots grooming patterns like asking for secrecy, pauses the chat and quietly tells the parent."

**Rule Bar.** "Parents don't fill in forms; they type a rule. The Local LLM turns it into a list of actions, and plain
code checks it and builds the change. The parent sees exactly what will change before anything applies."

**Time-up.** "Judge Demo Mode squeezes a minute into two seconds so you don't have to wait. When time's up, the child
asks for more, and the parent approves from the dashboard."

**Tamper drill (D12).** "Can a child just remove the extension? In production ShieldArc ships from the Chrome Web Store
and is force-installed, so Remove is greyed out. In this local build we lock the extensions page and prove tamper
detection live." *(Remove it now.)* "There: a critical alert and a ledger entry."

*D20, if asked about other browsers:* "Edge is fully blocked by policy, so Chrome is the only browser on the child's
account. Firefox and Brave are out of scope for this build, and we say so."

**Close (D22).** "**Zero content uploaded: no raw images, chats or browsing history ever leave the laptop.** In
production, only small alert summaries would sync to a parent's phone." *(Reset Demo.)* "And Reset Demo puts everything
back, ready for the next family."

## Questions judges may ask (short, honest answers)

- **"Can't the child just kill the backend?"** The extension fails closed: blocks, timers, blur and the self-harm shield keep working from the cached policy, and alerts queue with their original times (D21; backend drill results in `docs/plans/03-tamper-drills.md`).
- **"What if the AI is slow or off?"** The AI features say "Local AI Engine Offline" and everything else keeps working. The health check notices within 15 s and recovers without a restart (measured: about 15 s each way).
- **"Is the ledger tamper-proof?"** Tamper-*evident*: edits that don't rebuild the chain are caught. Someone with write access to the database file could rebuild it, so we never say "can't be altered".
- **"Can a determined teenager defeat it?"** Someone who can run code on the laptop can fake heartbeats; the Standard account is what stops that. We detect removal; we don't claim to prevent it in a local build.

## Known gaps to settle in rehearsal

1. **Instagram offline.** In Airplane Mode `instagram.com` doesn't load, so there's no page to count time on. The Rule Bar beat stays on Instagram (it shows the rule); the time-up beat uses `social-feed.localhost` with the 1 min timer from setup. The Voice says "our offline stand-in for Instagram". If you'd rather have one site for both beats, change the Rule Bar line to name the feed.
2. **"Weekends only" on a weekday.** A timer with days that don't include today doesn't apply (D43). On a weekday, Apply Live narrows the Kid preset's every-day Instagram timer to Mon–Fri and adds 45 min on Sat–Sun. Read the preview aloud; that *is* the point of the beat.
3. **Model warm-up.** If the first Rule Bar or Supervisor call is slow, it wasn't warmed. Do both off-camera in setup.
4. **Meme Shield and Reality Lens** are on the Red-Team Lab but not in the 3 minutes. Show them only if a judge asks and the extension side has landed.

## Rehearsal log (3× in full Airplane Mode, on the demo laptop)

| # | Date | Total time | What broke | Fix (crashes only) |
|---|---|---|---|---|
| 1 | | | | |
| 2 | | | | |
| 3 | | | | |

After the last run: `unlock.ps1` as admin, Airplane Mode off.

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
- **No "add timer" form exists in Sites & Timers.** Set the 1-minute feed timer with the Rule Bar: *Give 1 minute a day on social-feed.localhost* → Preview → Apply Live (0.6 s).
- **Warm the image model after any Chrome restart:** open the blur feed once off-camera. The first image after a restart took 18.7 s while the model loaded; it stayed hidden meanwhile (fail-closed), but it looks slow on camera.
- **Press Lock now before handing over the laptop.** The parent sign-in lives in the tab and lasts up to 15 min. Chrome's "continue where you left off" restores it after a restart.

**Recovery during a run:**
- *AI chip says offline:* check `curl http://127.0.0.1:11434/api/version`. If it's refused, run `ollama serve` (with `OLLAMA_KEEP_ALIVE=-1`), then wait up to 15 s for the chip.
- *Dashboard won't load:* use `http://localhost:3000`, not `127.0.0.1`. If `npm run dev` died, restart it; the extension falls back to the cached policy meanwhile.
- *A timer ran out early in rehearsal:* Reset Demo (14 ms measured) puts timers, grants and guards back to Kid defaults. It doesn't change Judge Demo Mode: switch that off yourself if you need real minutes.
- *Extension removed in the tamper beat:* after `unlock.ps1`, Load unpacked `apps/extension/dist` again. Its local usage starts from zero (a known limit: removal is detected, and the lock blocks `chrome://extensions`).
- *ISP blocks a real site* (e.g. tiktok.com doesn't load on some Indian networks): the block page still shows, because the DNR redirect needs no network. Keep the demo on `*.localhost`.
