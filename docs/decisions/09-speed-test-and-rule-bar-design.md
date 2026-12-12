# 09 — Speed test outcomes and Rule Bar design

- **Date:** 2026-12-12
- **Deciders:** Lokesh, Dishant
- **Status:** Accepted (D46 confirmed on Dishant's laptop, 2026-12-12).
- **Evidence:** [findings/03](../findings/03-speed-test-results.md)

## D42: The Rule Bar model outputs actions, never a policy patch
The model returns `{ actions: RuleAction[] }`, one of: `block_site`, `unblock_site`, `time_limit`, `block_during`, `guard_on`, `guard_off`, `set_blur_strict`, `set_blur_balanced`, `hide_shorts`, `show_shorts`, `set_bedtime`, `unsupported`. A pure function `actionsToPatch(current, actions, text)` builds the `PolicyPatch`. It:
- accepts a site only if it's in the known-sites alias table or appears in the parent's text; otherwise it becomes an `unsupported` note;
- keeps the existing guard rails (no more than 2 guards off, no clearing all blocks, without explicit wording).

The system prompt includes the action list, the alias table, day and time conventions, and two examples. Measured: 6/7 correct with qwen2.5:7b, versus about 1–2/5 for direct patch writing.

## D43: Contract additions (additive)
- `BlockedDomain.schedule?: { start: string; end: string; days: number[] }` for "block X after 9 PM". DNR rules apply it like a per-site bedtime.
- `SiteTimer.days?: number[]` for "45 minutes on weekends only". Outside those days the timer doesn't apply.

## D44: Supervisor lock threshold is 0.5, not 0.7
Real grooming messages scored 0.6–0.7 with both qwen2.5 3b and 7b. Lock at **score ≥ 0.5 with a non-safe verdict**, or on any keyword pre-screen hit.

## D45: NSFWJS loads once, when the offscreen document starts
The cold load took 4.0 s (target 3 s); classification is fast (58 ms average). Load the model at offscreen startup and keep it. Until it's ready, images stay blurred (fail-closed).

## D46: Model is qwen2.5:7b, with qwen2.5:3b as the fallback
- 7b on the RTX 5070 Ti: 0.24–0.45 s per Rule Bar call, 0.3 s per Supervisor call, 4.8 GB VRAM, and the best accuracy.
- **Confirm on Dishant's RTX 3050 (6 GB):** if 7b stays under 3 s warm there, use 7b on both. Otherwise both laptops use 3b (the backup must run the same demo, D34) and the Rule Bar prompt gets more examples.
- `LLM_MODEL` env var, so switching is one setting.
- Ollama stays (no llama.cpp comparison needed: every call is already well under the 3 s target on the GPU).
- **Confirmed 2026-12-12:** on the RTX 3050 (6 GB), 7b runs 1.0–1.9 s per Rule Bar call and 1.1–1.5 s per Supervisor call (16 % on CPU), with the same 6/7 and 4/4 accuracy. 7b on both laptops. Re-check during Task 7.3 with everything running, because VRAM is nearly full ([findings/03](../findings/03-speed-test-results.md)).
