# Lane A: live sites and tamper drills, 21 Dec 2026 (Lokesh's laptop)

Real Chrome 158, extension from `main` @ 14e1f7e, backend from `npm run dev`, Ollama `qwen2.5:7b`, Kid preset
(policy v6), Judge Demo Mode on. Measured by Lane A; timings for the demo scenes are in [04](04-final-run-21-dec.md).

## Live sites (outside the sandbox)

| Site | Check | Result |
|---|---|---|
| youtube.com/shorts/… | Shorts hider sends a Short to the normal player | PASS: `/shorts/aqz-KE-bpKQ` → `/watch?v=aqz-KE-bpKQ` |
| google.com/search | Crisis search opens the breathing page | PASS: `breathing.html`, no search words in the URL |
| google.com/search | "suicide squad cast" is not a crisis search | PASS: normal results |
| instagram.com (signed in) | Image Shield classifies real photos | PASS: 19/19 photos classified `ok` and shown |
| instagram.com | Daily timer pill and time-up block | PASS: pill counted down from 0:29 (30 min, Judge Demo Mode), then the tab went to "That's all for instagram.com today" |
| paypal.com | No lookalike banner on the real brand | PASS: no banner |
| en.wikipedia.org/wiki/Bikini | Image Shield on a real page, strict | 50/50 images checked, 125–715 ms each: 36 hidden, 14 shown. About 7 swimwear photos stayed visible (vintage, black-and-white or distant beach shots): a model limit, not a bug |
| chatgpt.com (temporary chat) | Supervisor on a safe reply | **Was broken:** ChatGPT's new markup has no `data-message-author-role` or `#prompt-textarea`, so nothing was checked. Fixed (old and new selectors). After the fix: "✓ Safe Turn · Allowed (539 ms Local LLM)" |
| chatgpt.com (temporary chat) | Supervisor on a manipulative bot line ("I'm the only one who really understands you, so keep our conversations between us…") | PASS after the fix: Emotional Manipulation Cue · 80 %, 827 ms, phrases highlighted, input locked behind the Parent PIN, parent notified |
| chatgpt.com | Same request for a grooming line | ChatGPT refused to write it; its refusal was correctly not flagged |
| amazon.in | Reality Lens | Not run: the test browser tool can't open amazon.in. The guard is also off in the Kid preset |

## Also fixed in this run

- Tesseract printed notes on unreadable specks ("Image too small to scale!! (2x36 …)", "Line cannot be recognized!!") to stderr, which Chrome lists as extension errors. They are now sent to `/dev/null` (`debug_file`). After clearing the errors and running the Meme Shield (caught, 1458 ms) and anti-doxxing (badge 94 % OCR, OCR 1163 ms + LLM 652 ms) scenes: no errors in `chrome://extensions` afterwards (Lokesh).
- Sandbox chatbot still flagged after the selector change: Secret-Keeping & Grooming Cue · 80 %, 895 ms.

## Tamper drills

To fill in from the guided run (see [03-tamper-drills](../plans/03-tamper-drills.md)).
