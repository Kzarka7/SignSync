// A simulated room for the Live reply path (plan F2, E3, E7): the real microphone hook, speech engines, voice level,
// read-aloud hook, echo guard and reply box run together on a virtual clock. Only the browser and the server are fakes:
// they hear whatever is said in the room, SignSync's own voice included (no echo cancellation).
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const src = path.join(__dirname, '../../src')
const compiled = new Map()

function compile(file) {
  if (!compiled.has(file)) compiled.set(file, new vm.Script(`(function(exports,require,G){with(G){${ts.transpileModule(
    fs.readFileSync(file, 'utf8').replaceAll('import.meta.env', '({})'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX, alwaysStrict: false } },
  ).outputText.replace(/^"use strict";/, '')}\n}})`, { filename: file }))
  return compiled.get(file)
}

exports.liveRoom = function ({ engine = 'auto', autoSendMs = 2500, online = true, noise = () => -62, lagMs = 300, finalMs = 900,
  whisper = { available: true }, micAllowed = true } = {}) {
  const room = { now: 0, online, whisper, micAllowed, serverUp: true, sent: [], words: [], turns: 0, focusLosses: 0, recognizers: [], tracks: [] }

  // --- virtual clock ---
  const timers = new Map(); let ids = 0
  const add = (fn, ms, every) => { timers.set(++ids, { fn, at: room.now + Math.max(0, ms || 0), every }); return ids }
  const drop = id => { timers.delete(id) }
  const takes = ms => new Promise(resolve => add(resolve, ms))
  const flush = () => new Promise(resolve => setImmediate(resolve))

  // --- react ---
  const slots = []; let cursor = 0, dirty = true, effects = []
  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]))
  const memo = (make, deps) => { const i = cursor++; if (!slots[i] || !same(slots[i].deps, deps)) slots[i] = { deps, value: make() }; return slots[i].value }
  const react = {
    useState(initial) {
      const i = cursor++
      const slot = slots[i] ??= { value: typeof initial === 'function' ? initial() : initial }
      slot.set ??= value => { const next = typeof value === 'function' ? value(slot.value) : value; if (!Object.is(next, slot.value)) { slot.value = next; dirty = true } }
      return [slot.value, slot.set]
    },
    useRef(initial) { const i = cursor++; return slots[i] ??= { current: initial } },
    useMemo: memo, useCallback: (fn, deps) => memo(() => fn, deps),
    useEffect(run, deps) {
      const i = cursor++
      if (!slots[i] || !same(slots[i].deps, deps)) { const old = slots[i]; slots[i] = { deps }; effects.push(() => { old?.cleanup?.(); slots[i].cleanup = run() }) }
    },
  }
  const element = (type, props) => ({ type, props })

  // --- what the room sounds like ---
  room.say = (text, { at = room.now, wordMs = 350, gapMs = 120, db = -30, who = 'person', pauses = {} } = {}) => {
    let t = at
    text.split(' ').forEach((word, i) => { room.words.push({ word, start: t, end: t + wordMs, db, who }); t += wordMs + (pauses[i] ?? gapMs) })
    room.words.sort((a, b) => a.start - b.start)
    return room.words.filter(w => w.who === who).at(-1).end
  }
  const levelNow = () => Math.max(noise(room.now), ...room.words.filter(w => w.start <= room.now && w.end > room.now).map(w => w.db))

  // --- browser speech recognition: interim words lagMs after they are said, final finalMs after the phrase ends ---
  class SpeechRecognition {
    constructor() { room.recognizers.push(this) }
    start() {
      if (this.on) throw Error('InvalidStateError'); this.on = true; this.from = room.now; this.last = ''; this.ended = 0
      this.tick = add(() => this.hear(), 100, 100)
      add(() => { if (!this.on) return
        if (!room.micAllowed) this.fail('not-allowed'); else if (!room.online) this.fail('network') }, 20)
    }
    fail(error) { this.onerror?.({ error }); this.end() }
    end() { if (!this.on) return; this.on = false; drop(this.tick); add(() => this.onend?.(), 1) }
    stop() { this.end() }
    hear() {
      const phrases = []
      for (const w of room.words) {
        if (w.start < this.from || w.end + lagMs > room.now) continue
        const p = phrases.at(-1)
        if (p && w.start - p.end < 600) { p.words.push(w.word); p.end = w.end } else phrases.push({ words: [w.word], end: w.end })
      }
      // A phrase is final once its silence is long enough: never while its next word is being said.
      const goesOn = p => room.words.some(w => w.start > p.end - 1 && w.start - p.end < 600 && w.start <= room.now)
      const results = phrases.map((p, i) => Object.assign([{ transcript: (i ? ' ' : '') + p.words.join(' '), confidence: .9 }],
        { isFinal: room.now >= p.end + finalMs && !goesOn(p) }))
      const key = JSON.stringify(results.map(r => [r[0].transcript, r.isFinal]))
      if (key === this.last) return
      const before = this.last ? JSON.parse(this.last) : []
      this.last = key
      this.onresult?.({ results, resultIndex: results.findIndex((r, i) => !before[i] || before[i][0] !== r[0].transcript || before[i][1] !== r.isFinal) })
    }
  }

  // --- microphone, level and recorder ---
  const getUserMedia = async () => {
    await takes(80)
    if (!room.micAllowed) throw Object.assign(Error('Permission denied'), { name: 'NotAllowedError' })
    if (room.micMissing) throw Object.assign(Error('Requested device not found'), { name: 'NotFoundError' })
    const listeners = []
    const track = { live: true, stop() { this.live = false }, addEventListener: (type, fn) => { if (type === 'ended') listeners.push(fn) },
      end() { if (!this.live) return; this.live = false; listeners.forEach(fn => fn()) } }
    room.tracks.push(track)
    return { track, getTracks: () => [track], getAudioTracks: () => [track] }
  }
  class AudioContext {
    createAnalyser() { return { fftSize: 1024, getFloatTimeDomainData: samples => { const a = 10 ** (levelNow() / 20); for (let i = 0; i < samples.length; i++) samples[i] = i % 2 ? a : -a } } }
    createMediaStreamSource() { return { connect() {} } }
    async close() {}
  }
  class MediaRecorder {
    constructor(stream) { this.stream = stream; this.state = 'inactive'; this.mimeType = 'audio/webm'; this.taken = new Set(); this.stops = [] }
    start(every) { this.state = 'recording'; this.spans = [[room.now, Infinity]]; this.timer = add(() => this.flush(), every, every); this.stream.track.addEventListener('ended', () => this.stop()) }
    pause() { this.state = 'paused'; this.spans.at(-1)[1] = room.now }
    resume() { this.state = 'recording'; this.spans.push([room.now, Infinity]) }
    flush() {
      const words = room.words.filter(w => !this.taken.has(w) && w.end <= room.now && this.spans.some(([a, b]) => w.start >= a && w.end <= b))
      words.forEach(w => this.taken.add(w))
      if (this.state !== 'paused') this.ondataavailable?.({ data: { size: 1, words: words.map(w => w.word) } })
    }
    stop() { if (this.state === 'inactive') return; this.flush(); this.state = 'inactive'; drop(this.timer); this.stops.forEach(fn => fn()) }
    addEventListener(_type, fn) { this.stops.push(fn) }
  }
  class Blob { constructor(parts) { this.words = parts.flatMap(p => p.words) } }
  const fetch = async (url, init) => {
    await takes(60)
    if (!room.serverUp) throw TypeError('Failed to fetch')
    if (url.endsWith('/speech/status')) return { ok: true, json: async () => room.whisper }
    return { ok: true, json: async () => ({ text: init.body.words.join(' '), confidence: 80, model: 'small' }) }
  }

  // --- SignSync's voice comes out of the speakers into the same room ---
  const voice = { getVoices: () => [], addEventListener() {}, removeEventListener() {}, cancel() {},
    speak(utterance) {
      const end = room.say(utterance.text.toLowerCase(), { at: Math.max(room.now + 60, room.voiceEnd ?? 0), who: 'signsync', db: -28 })
      room.voiceEnd = end
      add(() => utterance.onend?.(), end - room.now - 100) // the end event comes slightly early
    } }

  const window = { SpeechRecognition, AudioContext, speechSynthesis: voice, addEventListener() {}, removeEventListener() {} }
  const store = new Map([['signsync.speechOutputSettings', JSON.stringify({ speechEngine: engine, autoSendMs })]])
  const globals = { window, SpeechRecognition, AudioContext, MediaRecorder, Blob, fetch, speechSynthesis: voice, console,
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text } },
    navigator: { get onLine() { return room.online }, mediaDevices: { getUserMedia } },
    localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    performance: { now: () => room.now }, Date: class extends Date { static now() { return room.now } },
    setTimeout: (fn, ms) => add(fn, ms), clearTimeout: drop, setInterval: (fn, ms) => add(fn, ms, ms), clearInterval: drop }

  const cache = new Map()
  function load(file) {
    if (cache.has(file)) return cache.get(file)
    const exports = {}; cache.set(file, exports)
    compile(file).runInThisContext()(exports, name => {
      if (name === 'react') return react
      if (name === 'react/jsx-runtime') return { jsx: element, jsxs: element, Fragment: 'fragment' }
      if (name === 'lucide-react' || name.endsWith('/Button') || name.endsWith('/ReadingDots')) return { default: 'button', Mic: 'i', Send: 'i', Square: 'i' }
      if (name.endsWith('/i18n')) return { t: text => text }
      if (name.endsWith('/client')) return { API_BASE_URL: 'http://api' }
      if (name.endsWith('/whisperHint')) return { whisperHint: () => '' }
      const base = path.resolve(path.dirname(file), name)
      return load(['.ts', '.tsx'].map(e => base + e).find(f => fs.existsSync(f)))
    }, globals)
    return exports
  }
  const { useSpeechRecognition } = load(path.join(src, 'hooks/useSpeechRecognition.ts'))
  const { useSpeechSynthesis } = load(path.join(src, 'hooks/useSpeechSynthesis.ts'))
  const { useEchoGuard } = load(path.join(src, 'hooks/useEchoGuard.ts'))
  const ReplyComposer = load(path.join(src, 'components/live/ReplyComposer.tsx')).default
  const { micNotice } = load(path.join(src, 'services/landmarks/liveMessages.ts'))
  const { isMicFailure } = load(path.join(src, 'hooks/useSpeechRecognition.ts'))

  // The Live page's wiring of these parts.
  function Page() {
    const speech = useSpeechRecognition()
    const synthesis = useSpeechSynthesis()
    useEchoGuard(speech, synthesis.isSpeaking)
    room.speech = speech; room.synthesis = synthesis
    room.banner = isMicFailure(speech.error) ? micNotice(speech.error, speech.retrying) : null
    return ReplyComposer({ speech, onSubmit: (text, confidence, typed) => room.sent.push({ text, typed, at: room.now }) })
  }
  const find = (node, test) => !node || typeof node !== 'object' ? null
    : Array.isArray(node) ? node.reduce((hit, n) => hit ?? find(n, test), null)
    : test(node.props ?? {}, node) ? node : find(node.props?.children, test)
  room.render = () => {
    for (let loops = 0; dirty; loops++) {
      if (loops > 25) throw Error('render loop')
      dirty = false; cursor = 0; effects = []; room.view = Page()
      const run = effects; run.forEach(effect => effect())
      const box = room.textBox()
      if (room.hadBox && !box) room.focusLosses++
      room.hadBox = !!box
    }
  }
  room.textBox = () => find(room.view, props => props.id === 'live-reply')
  room.type = async text => { room.textBox().props.onChange({ target: { value: text } }); await room.settle() }
  room.pressMic = async () => { find(room.view, props => 'aria-pressed' in props).props.onClick(); await room.settle() }
  room.pressSend = async () => { const done = room.view.props.onSubmit(); await room.settle(); await done; await room.settle() }
  room.settle = async () => { for (let i = 0; i < 3; i++) { await flush(); room.render() } }
  room.speakAloud = async text => { room.synthesis.speak(text, 'en'); await room.settle() }
  room.until = async time => {
    for (;;) {
      let next = null
      for (const [id, timer] of timers) if (timer.at <= time && (!next || timer.at < next.timer.at)) next = { id, timer }
      if (!next) break
      room.now = Math.max(room.now, next.timer.at)
      if (next.timer.every) next.timer.at += next.timer.every; else timers.delete(next.id)
      next.timer.fn()
      await flush(); room.render()
    }
    room.now = Math.max(room.now, time)
  }
  room.wait = ms => room.until(room.now + ms)
  room.close = () => { for (const slot of slots) slot?.cleanup?.(); timers.clear() }
  room.render()
  return room
}
