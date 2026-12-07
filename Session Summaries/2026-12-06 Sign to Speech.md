# Sign to Speech

**What was asked**
Build sign → speech (text-to-speech) for Live Conversation, supporting English and Filipino with English as the default. Follows [[2026-12-05 Speech Flow Review]].

**What changed** (all in `Frontend/src`)
- New `services/speech/speechOutputSettings.ts`: language (`en` default / `fil`), auto-speak, rate, and a saved voice per language, stored in browser localStorage.
- New `services/speech/speechVoices.ts`: picks a voice per language (prefers natural voices; Filipino = fil-PH/tl-PH) and splits long text for Chrome.
- New `services/speech/speechSynthesisService.ts`: wraps the browser's `speechSynthesis`, with a mock version behind `VITE_USE_MOCK_SPEECH`.
- New `services/speech/signSpeech.ts`: turns signs into a sentence. English uses the curated `previewLabCaption` rules when they apply, otherwise word by word. Filipino is a word-by-word lexicon covering all 100 live signs, PARENTS and the 12 IX/POSS pronouns.
- New `services/speech/signUtteranceBuffer.ts`: groups signs and flushes after a 1.5 s pause.
- New hooks `useSpeechSynthesis.ts` (queue, replay, cancel, progress) and `useSignToSpeech.ts`.
- `speechRecognitionService.ts`, `useSpeechRecognition.ts`: added `pause`/`resume` echo guard and `isPaused`.
- `LiveConversationPage.tsx`: speaks confirmed signs and sent fingerspelled words; says pending signs when recognition stops; mutes the mic while speaking plus a 300 ms tail; cancels speech on End.
- `PlaybackPanel.tsx`: real replay/stop, progress bar and elapsed time, EN/FIL toggle, auto-speak toggle, missing-voice warning.
- `DetectionStatusPanel.tsx`: speaker row shows Speaking / Ready / Unsupported.
- `AvatarPanel.tsx`: shows "Paused while SignSync speaks…".
- New `components/settings/SpeechOutputSettings.tsx` (language, voice, rate, auto-speak, Test voice), added to `SettingsPage.tsx` and `SettingsNav.tsx`.
- New `Frontend/tests/signToSpeech.test.cjs` (13 tests).
- Verified: `npx tsc -p tsconfig.json --noEmit` passes. Full suite `node --test tests/*.test.cjs`: 400/400 pass. `graphify update .` rebuilt the graph.

**Decisions and caveats**
- Uses the browser's built-in text-to-speech (no backend change). Azure Filipino voices can replace it later behind `ISpeechSynthesisService`.
- Filipino output reads each sign word by word; it is not grammatical Filipino. The lexicon is a draft for native-speaker review (e.g. WELCOME = "maligayang pagdating").
- Chrome has no Filipino voice; Edge does (Angelo/Blessica). Without one, the panel warns and the default voice is used.
- Speech settings are saved per browser; the backend `voice: "fil-male"` field is not used.

**Not done / open**
- Not checked in the browser: the frontend (5173) and backend (8000) dev servers were not running.
- Filipino lexicon needs review by native speakers (P2/P3).

Related: [[Project Home]]
