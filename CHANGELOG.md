# Changelog

## 4.0.1 — 2026-12-22
Fixes from a real end-to-end sample render (headless Chrome, offline MP4):
- three.js 0.170.0 is now self-hosted in `vendor/` — the app previously
  died completely if the CDN was unreachable (module import failure).
- Offline audio: AAC preferred, Opus-in-MP4 fallback when the browser has
  no AAC encoder (e.g. Chromium); audio support is checked before
  rendering frames instead of after (fail fast).
- QA panel: props named anywhere in the full sentence no longer trigger
  false "not named in the line" warnings on clause sub-shots.
- 23 node tests (added Opus muxer test).

## 4.0.0 — 2026-12-22
Phase 1–4 quality overhaul addressing the audit weaknesses:
- Offline deterministic MP4 render (WebCodecs H.264+AAC, in-repo muxer,
  fixed timestep, cancel, tab-hidden safe); real-time kept as fallback.
- Real word timings: alignment JSON import, exact cuts/captions/lip-sync;
  estimated timing remains as fallback.
- AI bible/shots schema validation with auto-repair + QA panel; render
  blocked only on unrepairable errors.
- Clause-level shots, 60s/~255-word default, shot grammar (wide on new
  set, no 3 same cameras), subject framing, caption safe zone, push-in.
- Visuals: procedural textures, sky gradient + sun/moon, mood lighting,
  signs with text, foreground dressing, extras, 3D particles, new prop
  shapes (prism/arch/wheel/star), hair styles/outfits/accessories/cheeks.
- Animation: timestep-based smoothing, distance gait, anticipation/holds,
  squash & stretch, prop arcs.
- Audio: synthesized SFX library mapped to actions/effects, improved
  ducking, ~−14 LUFS normalisation, optional server TTS (Fish/ElevenLabs
  via env keys, per-line, ElevenLabs word timings).
- Script guardrails: structure check, single-line regenerate, chunked
  bible for long scripts (no truncation), bible summary in shot context.
- Product: config.js, IndexedDB saves incl. audio, per-scene editing,
  cover + posting pack export, 22 node tests.

## 3.x (previous)
Real-time MediaRecorder capture, estimated timing, unvalidated AI plan,
one shot per sentence, primitive flat visuals.
