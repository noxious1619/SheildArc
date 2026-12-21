# Final run, 21 Dec 2026 (Lokesh's laptop)

Reported by Lokesh (Lane A) on 21 Dec 2026, after PR #53. Copied here as reported; nothing was re-measured by Lane B. Lane B's own measurements are in [03-speed-test-results.md](03-speed-test-results.md).

## Tests

`npm test` at the root: every workspace passed.

## Demo scenes: timings

| Check | Measured |
|---|---|
| Chatbot Supervisor | 870 ms |
| Meme Shield (OCR + Local LLM) | 1631 ms |
| Anti-doxxing | OCR 2179 ms + LLM 776 ms |
| Reality Lens | 2260 ms |
| Rule Bar | 0.5–0.6 s |
| Policy sync, dashboard to extension | 11–23 ms |
| Reset Demo | 14 ms |
| First blur after a Chrome restart (model loading) | 18.7 s |

## Drills

| Drill | Result |
|---|---|
| `lock.ps1`, then `verify.ps1 -Expect Locked` | PASS, 6/6 |
| Chrome restarted while locked | PASS, no tamper alert |
| Extension removed (Drill A) | PASS, `critical` "Extension Tampered" |
| `unlock.ps1` with the PIN | PASS |
| Graceful pause | PASS, no alert |
| Requests to the internet by ShieldArc (`egressCount`) | 0 for the whole run |

## Notes from the run, and what happened to them

| Note | Status |
|---|---|
| Reality Lens is off in Kid Mode | As designed (the Kid preset keeps it off). Turn it on in the Control Room for the shop scene. |
| Sites & Timers had no form to add a timer | Fixed in #57: Set timer form (site, minutes, every day/weekdays/weekends) and an All timers list with remove. |
| The first blur after a Chrome restart takes 18.7 s while the model loads | Known limit, now in the README. It fails closed: images stay blurred until the model is ready. |
| The parent sign-in survives a Chrome restart for up to 15 min (session restore brings back sessionStorage) | Fixed in #57: the sign-in also ends after 5 minutes without parent activity. **Lock now** still ends it at once. |
| Reset Demo keeps Judge Demo Mode as it was | As designed. |

## Still open

- Fake backend on `:4000`: signed policies (Task 7.1; a known limit in the README).
- A challenge-based unlock pause for the D18 setup, where `unlock.ps1` never sends the PIN to a backend running as the child.
- Checks on live sites (outside the sandbox).
- Tamper drills B–F, and the itemised 3.1 manual checks.
- The walkthrough video (Task 8.2).
