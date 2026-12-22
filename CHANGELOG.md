# Changelog

## 4.1.0 — 2026-12-22
Fixes from Yona's generated Midnight Market video (market never appeared,
cone cupcakes, red slab covering narrator, backs of heads, dark flat night):
- Story shown: new `market` set (striped stalls, crates, string lights,
  clock tower showing 3:00, MIDNIGHT MARKET sign, warm practicals),
  `sunrise` time + `vanish` effect; readable named prop builders
  (cupcake/candle/clock/bed/book/stall/lantern/duck/ladder/door/tree/
  sandwich/cake) with emissive glow; AI prompts use them.
- Validation/QA: lines naming a thing/place auto-repair the shot
  (market line -> market set, named prop added beside actors, sunrise/
  vanish detected); actor separation (no merging), prop-occlusion repair;
  same-background run warnings.
- Framing: camera solver fits actors + key props on every camera,
  front-hemisphere orbit, close-up minimum distance (no cropped heads/
  arms), front-biased actor yaw, subjects fill frame (less empty pavement).
- Look: brighter night (moon rim, face fill, practicals, exposure),
  varied houses/prism roofs/framed windows, signs fully in frame,
  finer ground texture, layered trees, badge icons, ball mouths,
  glasses frames (eyes visible).
- Directing: background variation per shot, script flaw/payoff/setup-only
  guardrails, captions raised to 68% safe zone, no orphan caption words.
- Audio: loudness calibration corrected and real-time path now also
  normalises to -14 LUFS / -1 dB peak (was -16.4 in Yona's video).
- 33 node tests (10 new in test/v41.test.js).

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
