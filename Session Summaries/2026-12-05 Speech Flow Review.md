# Speech Flow Review

**What was asked**
Read the system and explain how speech works in both directions (speech → sign, sign → speech), as a starting point for planning the speech integration.

**What changed**
- No code changed. Read-only review of `Frontend/src` (speech service, hooks, live page, avatar, playback, settings, device readiness) and `Backend/app` (models, ws/translate.py, settings data).
- `graphify query` failed with `could not load graph: [Errno 22] Invalid argument`, so I searched the files directly.

**Decisions and caveats** (findings; no decisions yet)
- Speech → sign: `AvatarPanel` mic → `useSpeechRecognition` → `RealSpeechRecognitionService` (Web Speech API, `en-US`, continuous, interim results, auto-restart). Pressing ✓ calls `submitSpeech` (adds a `speech` message with hardcoded 98/97 confidence) and then `useAvatarRenderer.render`. `RealAvatarRenderService` is a stub, and the mock just splits words. The avatar is a static SVG. `public/models/mannequin.glb` is not used anywhere, and `three` is not installed.
- Sign → speech: confirmed signs and fingerspelled words become `sign` messages that are only shown as text (`SpeechSubtitle`, timeline). No text-to-speech exists (no `speechSynthesis`). The `voice: "fil-male"` setting and the speaker test exist but nothing uses them for speech.
- Backend never receives speech. `MessageSource` is missing `phrase`, and `confidence` is required.
- `PlaybackPanel` is a static placeholder. The avatar speed buttons and the `avatarSpeed` setting are not connected to anything.

**Not done / open**
- Pick which direction to build first. Decide where text → gloss runs (frontend lookup or backend) and whether TTS speaks each sign or each sentence.
- Fix the graphify graph load error.

Related: [[Project Home]]
