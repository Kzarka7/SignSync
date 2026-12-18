// Offline replay of Recognition Lab camera exports (joint v3 All, segmented) through the same recognizer code the
// Lab and Live use (createDiagnosticSession), with the readings from the running backend.
//
//   node --max-old-space-size=8192 scripts/replayCameraDiagnostics.cjs <export.json | folder> [...]
//        [--expect "<file-substring>=IX-2 SAD WHY|IX-2 SAD WHY"] [--variant name=json ...] [--cache cache.json]
//        [--endpoint ws://localhost:8000/ws/translate | --local] [--latency 50] [--out report.json]
//        [--model lab-joint-v3-all-heldout-p1] [--settings 90/50]
//
// - Frames are fed in recorded order. A reading arrives `latency` ms of recorded time after its window was sent
//   (the 12-15 camera runs: median round trip 46 ms), so windows replaced while a reading is in flight, and
//   readings discarded because tracking changed meanwhile, happen as on camera.
// - Each export's own recognition settings (acceptance time, minimum confidence) are used, unless --settings gives a
//   minimum confidence (%) and acceptance (ms) to replay every export with, e.g. --settings 90/50 (the defaults).
// - --local reads the models in-process through Backend/scripts/predict_worker.py (no dev server; works in a worktree).
// - --model sends the readings to another model (e.g. a held-out fold) while the session keeps the export's own rules.
// - --variant runs the same exports again with extra session options (e.g. --variant a3='{"reanchorAfterNonSign":true}').
//   Every variant is compared with the baseline (current code, no extra options).
// - --expect gives what was meant to be signed in a run (signs separated by spaces, sentences by |); the accepted
//   signs are aligned to it (edit distance) and counted as correct, extra (inserted) and missed.
// Local developer tooling: reads exports and asks the backend for readings; changes nothing.
const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const load = require('./loadTypeScript.cjs')

const root = path.resolve(__dirname, '..')
const { createDiagnosticSession } = load(path.join(root, 'src/services/landmarks/recognitionDiagnostics.ts'))
const { jointV2SessionOptions } = load(path.join(root, 'src/services/landmarks/jointV2Gates.ts'))

function parseArgs(argv) {
  const args = { inputs: [], expect: [], variants: [], endpoint: 'ws://localhost:8000/ws/translate', latency: 50, cache: null, out: null,
    local: false, model: null, settings: null }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--expect') { const [k, v] = argv[++i].split('='); args.expect.push([k, v.split('|').map(s => s.trim().split(/\s+/))]) }
    else if (a === '--variant') { const s = argv[++i], at = s.indexOf('='); args.variants.push([s.slice(0, at), JSON.parse(s.slice(at + 1))]) }
    else if (a === '--endpoint') args.endpoint = argv[++i]
    else if (a === '--latency') args.latency = Number(argv[++i])
    else if (a === '--cache') args.cache = argv[++i]
    else if (a === '--out') args.out = argv[++i]
    else if (a === '--local') args.local = true
    else if (a === '--model') args.model = argv[++i]
    else if (a === '--settings') args.settings = parseSettings(argv[++i])
    else if (a === '--dump') { const [v, r] = argv[++i].split(':'); const [from, to] = r.split('-').map(Number); args.dump = { variant: v, from, to } }
    else args.inputs.push(a)
  }
  return args
}

// '90/50' -> minimum confidence 90%, acceptance 50 ms.
function parseSettings(text) {
  const [confidence, acceptanceMs] = String(text).split('/').map(Number)
  if (!(confidence >= 50 && confidence <= 100) || !(acceptanceMs >= 1 && acceptanceMs <= 1000)) throw Error('--settings expects <confidence %>/<acceptance ms>, e.g. 90/50')
  return { minimumConfidence: confidence / 100, acceptanceMs }
}

// The export's recognition settings with another minimum confidence and acceptance, built as the app builds them
// (liveRecognitionPolicy.ts getRecognitionConfirmation: 150 ms stride, at least 2 confirming readings).
function withSettings(data, override) {
  if (!override) return { settings: data.settings, minimumConfidence: data.minimumConfidence }
  const strideMs = data.settings.strideMs ?? 150
  const confirmationWindows = Math.max(2, Math.ceil(override.acceptanceMs / strideMs))
  return { minimumConfidence: override.minimumConfidence, settings: { ...data.settings, strideMs,
    confirmationMs: override.acceptanceMs, confirmationWindows, confirmationHistory: confirmationWindows + 2 } }
}

function exportFiles(inputs) {
  return inputs.flatMap(input => fs.statSync(input).isDirectory()
    ? fs.readdirSync(input).filter(f => /^signsync-camera-diagnostics-.*\.json$/.test(f)).sort().map(f => path.join(input, f)) : [input])
}

// One backend connection per model, renewed before the backend's 1000-request limit per connection; readings are
// cached by the exact model input (the model is deterministic).
function createPredictor(endpoint, cache) {
  const sockets = new Map()
  function socketFor(model) {
    const current = sockets.get(model)
    if (current && current.sent < 900) return current
    if (current) current.retire()
    const url = new URL(endpoint); url.searchParams.set('model', model); url.searchParams.set('diagnostics', '1')
    const socket = new WebSocket(url), waiting = new Map()
    const ready = new Promise((resolve, reject) => {
      socket.addEventListener('error', () => reject(Error('Cannot reach the backend at ' + url)))
      socket.addEventListener('message', event => {
        const message = JSON.parse(event.data)
        if (message.type === 'status' && message.payload.state === 'ready') resolve()
        else if (message.type === 'error') { for (const w of waiting.values()) w.reject(Error(message.payload.message)); waiting.clear() }
        else if (message.type === 'prediction') { const w = waiting.get(message.payload.requestId); if (w) { waiting.delete(message.payload.requestId); w.resolve(message.payload) } }
      })
    })
    let retired = false
    const closeWhenIdle = () => { if (retired && !waiting.size) socket.close() }
    const entry = { ready, sent: 0, send(request) {
      entry.sent++
      return new Promise((resolve, reject) => { waiting.set(request.requestId, { resolve, reject }); socket.send(JSON.stringify({ type: 'sign', payload: request })) })
        .finally(closeWhenIdle)
    }, retire() { retired = true; closeWhenIdle() }, close() { socket.close() } }
    sockets.set(model, entry)
    return entry
  }
  let calls = 0, hits = 0
  return {
    async predict(model, request) {
      const key = model + ':' + createHash('sha1').update(JSON.stringify(request.frames)).digest('hex')
      if (cache.has(key)) { hits++; return { ...cache.get(key), requestId: request.requestId } }
      const socket = socketFor(model); await socket.ready
      const payload = await socket.send(request); calls++
      const { requestId, ...kept } = payload
      cache.set(key, kept)
      return { ...kept, requestId: request.requestId }
    },
    stats: () => ({ calls, hits }),
    close() { for (const s of sockets.values()) s.close() },
  }
}

// The same readings without a web server: one Python process (Backend/scripts/predict_worker.py) loads the models from
// this checkout's Backend code. Cached the same way as the socket predictor.
function createLocalPredictor(cache) {
  const { spawn } = require('node:child_process')
  const backend = path.resolve(root, '..', 'Backend')
  const python = process.env.SIGNSYNC_PYTHON ?? [path.resolve(root, '..', '.venv-gru', 'Scripts', 'python.exe'),
    path.resolve(root, '..', '..', '..', '..', '.venv-gru', 'Scripts', 'python.exe')].find(p => fs.existsSync(p)) ?? 'python'
  const worker = spawn(python, [path.join(backend, 'scripts', 'predict_worker.py')], { cwd: backend, stdio: ['pipe', 'pipe', 'pipe'] }) // Backend has no .env; Frontend's would break its settings
  let errorTail = ''
  worker.stderr.on('data', chunk => { errorTail = (errorTail + chunk).slice(-4000) })
  const waiting = new Map()
  let buffered = '', nextId = 0, calls = 0, hits = 0, failed = null
  worker.on('exit', code => { failed = Error('Prediction worker stopped (exit ' + code + '): ' + errorTail.trim().split('\n').slice(-3).join(' | ')); for (const w of waiting.values()) w.reject(failed); waiting.clear() })
  worker.stdout.setEncoding('utf8')
  worker.stdout.on('data', chunk => {
    buffered += chunk
    for (let at = buffered.indexOf('\n'); at >= 0; at = buffered.indexOf('\n')) {
      const line = buffered.slice(0, at); buffered = buffered.slice(at + 1)
      if (!line.trim()) continue
      const message = JSON.parse(line), w = waiting.get(message.id)
      if (!w) continue
      waiting.delete(message.id)
      if (message.error) w.reject(Error(message.error)); else w.resolve(message.payload)
    }
  })
  return {
    async predict(model, request) {
      const key = model + ':' + createHash('sha1').update(JSON.stringify(request.frames)).digest('hex')
      if (cache.has(key)) { hits++; return { ...cache.get(key), requestId: request.requestId } }
      if (failed) throw failed
      const id = nextId++
      const payload = await new Promise((resolve, reject) => {
        waiting.set(id, { resolve, reject })
        worker.stdin.write(JSON.stringify({ id, model, request }) + '\n')
      })
      calls++
      const { requestId, ...kept } = payload
      cache.set(key, kept)
      return { ...kept, requestId: request.requestId }
    },
    stats: () => ({ calls, hits }),
    close() { worker.stdin.end() },
  }
}

// Request ids must be unique on one backend connection, across exports and variants.
let requestCounter = 0
async function replay(data, predictor, latency, extra, { predictModel = data.modelMode, override = null } = {}) {
  const chosen = withSettings(data, override)
  let clock = 0
  const outstanding = []
  const options = {
    source: 'camera', name: 'replay', recognitionMode: 'segmented', segmentAcceptance: 'confirmation',
    modelMode: data.modelMode, minimumConfidence: chosen.minimumConfidence, waitForConfirmation: true,
    settings: chosen.settings, wallClockWindows: true, poseGuidedOcclusion: true,
    ...jointV2SessionOptions(data.modelMode), ...extra,
    now: () => clock, id: () => 'replay-' + (requestCounter++),
    predict: request => new Promise((resolve, reject) => {
      outstanding.push({ at: clock + latency, fetch: predictor.predict(predictModel, request), resolve, reject })
    }),
    onChange() {},
  }
  const session = createDiagnosticSession(options)
  const flush = () => new Promise(resolve => setImmediate(resolve))
  async function settle(until) {
    for (;;) {
      outstanding.sort((a, b) => a.at - b.at)
      if (!outstanding.length || outstanding[0].at > until) return
      const next = outstanding.shift()
      try { next.resolve(await next.fetch) } catch (error) { next.reject(error) }
      await flush(); await flush()
    }
  }
  for (const frame of data.frames) {
    await settle(frame.timestamp)
    clock = frame.timestamp
    await session.observeFeatures({ timestamp: frame.timestamp, features: frame.features, valid: frame.valid })
    await flush()
  }
  await settle(Infinity)
  const state = session.state
  if (state.failure) throw Error('Recognizer stopped: ' + state.failure)
  const transcript = state.transcript.map(t => ({ requestId: t.requestId, label: t.label, score: t.score, decisionMs: t.decisionMs, alternatives: t.alternatives }))
  // The replayed tracking and gesture events, for the sentence path (replaySet.cjs). Stopping only closes open segments.
  session.stop('Complete')
  const { trackingEvents, segmentationEvents } = session.report()
  return { transcript, rows: state.rows, trackingEvents, segmentationEvents, durationMs: data.frames.at(-1)?.timestamp ?? 0 }
}

// Edit-distance alignment of accepted labels to the intended ones.
function align(got, want) {
  const n = got.length, m = want.length, d = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => i + j))
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (got[i - 1] === want[j - 1] ? 0 : 1))
  let i = n, j = m, correct = 0, extra = [], missed = [], wrong = []
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && d[i][j] === d[i - 1][j - 1] + (got[i - 1] === want[j - 1] ? 0 : 1)) {
      if (got[i - 1] === want[j - 1]) correct++; else wrong.push(`${want[j - 1]}→${got[i - 1]}`); i--; j--
    } else if (i > 0 && d[i][j] === d[i - 1][j] + 1) { extra.push(got[i - 1]); i-- }
    else { missed.push(want[j - 1]); j-- }
  }
  return { correct, extra: extra.reverse(), missed: missed.reverse(), wrong: wrong.reverse(), intended: m }
}

function reasons(rows) {
  const count = {}
  for (const row of rows) count[row.reason] = (count[row.reason] ?? 0) + 1
  return count
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (!args.inputs.length) throw Error('Usage: node scripts/replayCameraDiagnostics.cjs <export.json | folder> [...] (see the header)')
  if (!args.local && typeof WebSocket === 'undefined') throw Error('Use Node.js 22 or newer for the built-in WebSocket client.')
  const cache = new Map(args.cache && fs.existsSync(args.cache) ? Object.entries(JSON.parse(fs.readFileSync(args.cache, 'utf8'))) : [])
  const predictor = args.local ? createLocalPredictor(cache) : createPredictor(args.endpoint, cache)
  const variants = [['baseline', {}], ...args.variants]
  const report = []
  try {
    for (const file of exportFiles(args.inputs)) {
      const data = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''))
      if (data.format !== 'signsync-continuous-diagnostics' || data.recognitionMode !== 'segmented' || !Array.isArray(data.frames))
        throw Error(file + ': expected a segmented camera diagnostics export')
      const name = path.basename(file)
      const expected = args.expect.find(([k]) => name.includes(k))?.[1]
      console.log(`\n== ${name}  (${data.modelMode}, acceptance ${data.settings.confirmationMs} ms, minimum ${data.minimumConfidence})`)
      console.log('   recorded:  ' + data.transcript.map(t => t.label).join(' '))
      if (expected) console.log('   intended:  ' + expected.map(s => s.join(' ')).join(' | '))
      const entry = { file: name, recorded: data.transcript.map(t => t.label), intended: expected ?? null, variants: {} }
      let baseline = null
      for (const [variant, extra] of variants) {
        const result = await replay(data, predictor, args.latency, extra, { predictModel: args.model ?? data.modelMode, override: args.settings })
        const labels = result.transcript.map(t => t.label)
        const summary = { labels, reasons: reasons(result.rows) }
        if (expected) summary.score = align(labels, expected.flat())
        if (variant === 'baseline') {
          baseline = labels
          summary.matchesRecording = align(labels, entry.recorded)
        } else summary.vsBaseline = align(labels, baseline)
        entry.variants[variant] = summary
        if (args.dump?.variant === variant) for (const row of result.rows) {
          if (row.decisionMs < args.dump.from || row.decisionMs > args.dump.to) continue
          const top = (row.prediction?.top3 ?? []).map(p => p.label + ':' + p.score.toFixed(2)).join(' ')
          console.log(`      ${(row.decisionMs / 1000).toFixed(2)} [${row.startMs | 0}-${row.endMs | 0}] ${row.reason.padEnd(34)} ${row.emit ? 'EMIT ' : '     '}${top}`)
        }
        const s = summary.score
        console.log(`   ${variant.padEnd(10)} ${labels.join(' ')}`)
        if (s) console.log(`   ${''.padEnd(10)} correct ${s.correct}/${s.intended}, extra [${s.extra.join(' ')}], missed [${s.missed.join(' ')}], wrong [${s.wrong.join(' ')}]`)
        if (summary.vsBaseline && (summary.vsBaseline.extra.length || summary.vsBaseline.missed.length || summary.vsBaseline.wrong.length))
          console.log(`   ${''.padEnd(10)} vs baseline: added [${summary.vsBaseline.extra.join(' ')}], lost [${summary.vsBaseline.missed.join(' ')}], changed [${summary.vsBaseline.wrong.join(' ')}]`)
        if (summary.matchesRecording) {
          const m = summary.matchesRecording
          console.log(`   ${''.padEnd(10)} vs recording: same ${m.correct}/${m.intended}, added [${m.extra.join(' ')}], lost [${m.missed.join(' ')}], changed [${m.wrong.join(' ')}]`)
        }
      }
      report.push(entry)
      if (args.cache) fs.writeFileSync(args.cache, JSON.stringify(Object.fromEntries(cache)))
    }
  } finally { predictor.close() }
  console.log('\nbackend calls', JSON.stringify(predictor.stats()))
  if (args.out) fs.writeFileSync(args.out, JSON.stringify(report, null, 1))
}

module.exports = { replay, align, exportFiles, createPredictor, createLocalPredictor, parseSettings, withSettings }
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1 })
