# 06 — Round 1 submission prep and LLM endpoint

- **Date:** 2026-12-10
- **Deciders:** Lokesh, Dishant
- **Status:** Accepted

## Context
Q19: the organisers haven't announced the Round 1 submission format. Q20: should we run the text model on llama.cpp's `llama-server` instead of Ollama?

## Decision

**D28: Until the format is announced, prepare a repo link, a README and a 2–3 minute demo video.** The README includes setup steps and a Credits section, because the rules require attribution for open-source libraries (see [findings/02](../findings/02-hackathon-rules.md)). When the format is announced, change only what it requires.

**D29: Keep Ollama, and call it through the OpenAI-style endpoint.**
- The backend calls `POST /v1/chat/completions` with `response_format: {type: "json_schema", json_schema: {schema: ...}}`. Ollama and llama-server both accept it, so switching servers means changing one base-URL setting.
- Ollama is started with `OLLAMA_KEEP_ALIVE=-1` because this endpoint doesn't take a per-request `keep_alive`. The warm-up call on startup and on Reset Demo stays. This supersedes how D24 sends `keep_alive` and `format`; the goal of D24 is unchanged.
- Switch to llama-server only if speed test 2b shows it at least 30 % faster, or if Ollama misses the 3 s target and llama-server meets it.

## Options considered
- llama-server from the start: more tuning options, but separate model downloads and process management. Ollama runs llama.cpp underneath anyway, so we'd likely gain little.
