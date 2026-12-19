// Plan A2: writes the Whisper hint words (the same list whisperHint.ts sends from Live) for the speech test set,
// so Backend/scripts/score_speech_set.py prompts Whisper exactly as the app does.
// Usage (in Frontend): node scripts/dumpWhisperHint.cjs [out.json]
const fs = require('node:fs')
const path = require('node:path')
const loadTypeScript = require('./loadTypeScript.cjs')

const out = process.argv[2] || path.join(__dirname, '../../Backend/scripts/speech_test_set/hint_words.json')
const { signWordList } = loadTypeScript(path.join(__dirname, '../src/services/speech/whisperHint.ts'))
const words = { en: signWordList('en'), fil: signWordList('fil') }
fs.writeFileSync(out, JSON.stringify(words, null, 2) + '\n')
console.log(`Wrote ${words.en.length} English and ${words.fil.length} Filipino words to ${out}`)
