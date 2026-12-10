# 03 — Tamper Detection, Offline Assets, Honest Labels

- **Date:** 2026-12-09
- **Deciders:** Lokesh, Dishant
- **Status:** Accepted. Policy behaviour must be confirmed in the speed test
- **Resolves:** Q10, Q11, Q12, Q13 from [README](README.md#open-questions)

## D12 — Detect extension removal; don't promise to prevent it (Q10)

- On a home (non-domain/MDM) Windows laptop, force-install only works for Chrome Web Store extensions, so our unpacked build **can** be removed.
- `lock.ps1` writes HKLM Chrome policies: `URLBlocklist` (`chrome://extensions`, `chrome://settings/reset`), `IncognitoModeAvailability`, `BrowserGuestModeEnabled`, `ForceGoogleSafeSearch`.
- Removal → live tamper alert via the heartbeat (D13).
- Pitch line: *"In production ShieldArc ships from the Chrome Web Store and is force-installed, so Remove is greyed out. In this local build we lock the extensions page and prove tamper detection live."*

## D13 — Heartbeats and no false tamper alerts (Q11)

- **Extension heartbeat** every 10–15 s, sent from the Offscreen Document / WebSocket. Not from `chrome.alarms` or a bare service-worker timer.
- **OS policy check:** the Node backend reads the registry policy keys every ~15 s. No Scheduled Task, no extra PowerShell loop.
- **Fire "Extension Tampered" only if** `chrome.exe` is running **and** the heartbeat stopped **and** no graceful-pause is active. `unlock.ps1` and Dev Mode both call `POST /api/system/graceful-pause` first.

## D14 — Family DNS is opt-in (Q12)

`lock.ps1 -EnableFamilyDns` sets `1.1.1.3`. **Off by default.**

## D15 — Senior uses the same anti-doxxing guard (Q13)

Same pre-send check, no new OTP/KYC form blocker.

## D16 — Honest AI labels and demo assets

- Replace "Local VLM" / "VLM Shield" with "On-Device AI" / "Meme Shield · OCR + Local LLM".
- Anti-doxxing test photo: readable printed name + ID number on a mock badge, **plus embedded GPS EXIF**.
- Test meme: the harm must be readable in its caption text.

## D17 — Smaller approved items

- **Strip** GPS EXIF before upload (not just detect).
- Reality Lens: the LLM returns exact page phrases; the content script finds those text nodes and anchors callouts on them.
- ~~**Dev Mode** = the PIN-protected escape hatch: unblocks `chrome://extensions` and pauses tamper alerts.~~ *Superseded by D19 in [04](04-windows-account-edge-failclosed.md): Dev Mode only pauses tamper alerts.* Test triggers live on the Red-Team sandbox.
- Image runtime for the speed test: **NSFWJS (TensorFlow.js)** first; ONNX Runtime Web only if TF.js hits an MV3 problem.
- **Offline:** bundle the tesseract.js worker + core (`corePath`, the whole core folder: tesseract.js 7 ships 6 `*.wasm.js` variants, see D35) + `eng.traineddata` locally. No CDN. The core also loads from jsDelivr by default.
- Build Meme Shield, Reality Lens and Chatbot Supervisor against the Red-Team sandbox first, and live sites only after that.
