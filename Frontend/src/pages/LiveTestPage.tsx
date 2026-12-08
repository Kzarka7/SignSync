import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ClipboardCheck, Download, Pause, Play, RotateCcw, SkipForward, StepForward, Trash2, Upload } from 'lucide-react'
import PageHeader from '../components/layout/PageHeader'
import Card from '../components/shared/Card'
import Button from '../components/shared/Button'
import CameraPanel from '../components/live/CameraPanel'
import { useContinuousLiveRecognition } from '../hooks/useContinuousLiveRecognition'
import { LIVE_CONVERSATION_MODEL, LIVE_FINGERSPELLING_MODEL } from '../services/landmarks/liveRecognitionPolicy'
import { getRecognitionSettings } from '../services/recognitionSettings'
import { LIVE_TEST_SCRIPTS, orderItems, scriptById, type LiveTestItem, type LiveTestMode } from '../services/liveTest/liveTestScripts'
import { compareRuns, LIVE_TEST_SCHEMA, runToCsv, scoreItem, summarizeRun, type Caption, type ItemResult, type LiveTestRun } from '../services/liveTest/liveTestScoring'
import { deleteRun, parseRunFile, readRuns, saveRun } from '../services/liveTest/liveTestStorage'

// Developer tool (Phase 5 Stage 1): measures Live recognition end to end.
// The signer follows a script; captions come from the same hook and models as
// Live Conversation, and are scored against what was asked. English only,
// like the Recognition Lab and Collector.

const AUTO_ADVANCE_MS = 900
const IGNORED = new Set(['REST', 'IDLE', 'IDLE_MOVEMENT'])

const percent = (value: number | null) => (value === null ? '—' : `${(value * 100).toFixed(1)}%`)
const seconds = (ms: number | null) => (ms === null ? '—' : `${(ms / 1000).toFixed(2)} s`)
const signed = (value: number | null, format: (v: number) => string) => (value === null ? '—' : `${value > 0 ? '+' : ''}${format(value)}`)

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

const fileName = (run: LiveTestRun, extension: string) =>
  `signsync-live-test-${run.scriptId}-${(run.signer || 'unknown').replace(/[^\w-]+/g, '_')}-${run.startedAt.slice(0, 16).replace(/[:T]/g, '')}.${extension}`

type Phase = 'setup' | 'running' | 'results'

export default function LiveTestPage() {
  const [runs, setRuns] = useState(() => readRuns(localStorage))
  const [scriptId, setScriptId] = useState(LIVE_TEST_SCRIPTS[0].id)
  const [signer, setSigner] = useState('')
  const [notes, setNotes] = useState('')
  const [autoAdvance, setAutoAdvance] = useState(true)
  const [phase, setPhase] = useState<Phase>('setup')
  const [mode, setMode] = useState<LiveTestMode>('signs')
  const [order, setOrder] = useState<LiveTestItem[]>([])
  const [index, setIndex] = useState(0)
  const [results, setResults] = useState<ItemResult[]>([])
  const [paused, setPaused] = useState(false)
  const [idleLeft, setIdleLeft] = useState<number | null>(null)
  const [shown, setShown] = useState<LiveTestRun | null>(null)
  const [compareId, setCompareId] = useState('')
  const [imported, setImported] = useState<LiveTestRun | null>(null)

  // The run's live state is kept in refs (captions arrive between renders);
  // `results` mirrors resultsRef for rendering.
  const run = useRef<LiveTestRun | null>(null)
  const promptAt = useRef(0)
  const indexRef = useRef(0)
  const resultsRef = useRef<ItemResult[]>([])
  const acceptingRef = useRef(false)
  acceptingRef.current = phase === 'running' && !paused
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const commit = (next: ItemResult[]) => { resultsRef.current = next; setResults(next) }

  const onCaption = useCallback((entry: { label: string; score: number; requestId: string }, replaces?: string) => {
    if (!acceptingRef.current || IGNORED.has(entry.label)) return
    const caption: Caption = { label: entry.label, score: entry.score, atMs: performance.now() - promptAt.current, requestId: entry.requestId }
    const at = indexRef.current
    commit(resultsRef.current.map((result, i) => {
      // A composed sign (PARENTS) replaces its first part wherever that landed.
      const replaced = replaces ? result.captions.findIndex(c => c.requestId === replaces) : -1
      if (replaced >= 0) {
        const kept = i === at ? caption : { ...caption, atMs: result.captions[replaced].atMs }
        return { ...result, captions: [...result.captions.slice(0, replaced), kept, ...result.captions.slice(replaced + 1)] }
      }
      return i === at && !replaces ? { ...result, captions: [...result.captions, caption] } : result
    }))
  }, [])

  const capture = useContinuousLiveRecognition(onCaption, { mode })
  const { feed } = capture
  const captureRef = useRef(capture)
  captureRef.current = capture

  const clearAdvance = () => {
    if (advanceTimer.current) clearTimeout(advanceTimer.current)
    advanceTimer.current = null
  }

  const finish = useCallback(() => {
    clearAdvance()
    captureRef.current.stop()
    const base = run.current
    if (!base) return
    const finished: LiveTestRun = { ...base, items: resultsRef.current, finishedAt: new Date().toISOString() }
    run.current = null
    setRuns(saveRun(localStorage, finished))
    setShown(finished)
    setCompareId('')
    setPhase('results')
  }, [])

  // Close the current item (time on screen, plus `update`), then show `target` or finish.
  const goTo = useCallback((target: number, update: (result: ItemResult) => ItemResult = r => r) => {
    clearAdvance()
    if (!run.current) return
    const now = performance.now()
    const at = indexRef.current
    commit(resultsRef.current.map((result, i) => (i === at ? update({ ...result, durationMs: now - promptAt.current }) : result)))
    promptAt.current = now
    if (target >= resultsRef.current.length) { finish(); return }
    indexRef.current = target
    setIndex(target)
  }, [finish])

  const next = useCallback(() => goTo(indexRef.current + 1), [goTo])
  const skip = useCallback(() => goTo(indexRef.current + 1, result => ({ ...result, skipped: true })), [goTo])
  const redo = useCallback(() => {
    clearAdvance()
    promptAt.current = performance.now()
    const at = indexRef.current
    commit(resultsRef.current.map((result, i) => (i === at ? { ...result, captions: [], redos: result.redos + 1 } : result)))
  }, [])
  // Items not reached are left out of the scores, like skipped ones.
  const finishNow = useCallback(() => {
    const at = indexRef.current
    commit(resultsRef.current.map((result, i) => (i > at ? { ...result, skipped: true } : result)))
    goTo(resultsRef.current.length)
  }, [goTo])

  // Recognition runs for the whole test once the camera is ready.
  // (After an error it waits for "Try again".)
  const captureIdle = !capture.running && !capture.loading && capture.countdown === null && !capture.error
  useEffect(() => {
    if (phase === 'running' && !paused && captureIdle && feed.cameraReady && feed.poseDetected) void captureRef.current.start()
  }, [phase, paused, captureIdle, feed.cameraReady, feed.poseDetected, mode])

  // Auto-advance once the item's captions are exactly what was asked.
  const item = order[index]
  const result = results[index]
  const exactNow = !!item && !!result && item.kind !== 'idle' && scoreItem(result).exact
  useEffect(() => {
    if (phase !== 'running' || !autoAdvance || !exactNow) return
    advanceTimer.current = setTimeout(next, AUTO_ADVANCE_MS)
    return clearAdvance
  }, [phase, autoAdvance, exactNow, next, result?.captions.length])

  // Idle items count down and move on by themselves.
  // Counts only while recognition is running, so a slow model load does not eat the idle time.
  const idleSecondsForItem = phase === 'running' && item?.kind === 'idle' ? item.idleSeconds ?? 20 : null
  useEffect(() => {
    if (idleSecondsForItem === null || paused || !capture.running) { setIdleLeft(idleSecondsForItem); return }
    const total = idleSecondsForItem * 1000
    const started = performance.now()
    promptAt.current = started
    setIdleLeft(idleSecondsForItem)
    const timer = setInterval(() => {
      const left = total - (performance.now() - started)
      if (left <= 0) { clearInterval(timer); next() } else setIdleLeft(Math.ceil(left / 1000))
    }, 250)
    return () => clearInterval(timer)
  }, [idleSecondsForItem, index, paused, capture.running, next])

  // Enter = next, R = redo, S = skip (Space and Esc stay start/stop recognition, as in Live).
  useEffect(() => {
    if (phase !== 'running') return
    const key = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || target?.closest('input, textarea, select')) return
      if (event.key === 'Enter') { event.preventDefault(); next() }
      else if (event.key.toLowerCase() === 'r') { event.preventDefault(); redo() }
      else if (event.key.toLowerCase() === 's') { event.preventDefault(); skip() }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [phase, next, redo, skip])

  function startRun() {
    const script = scriptById(scriptId)
    if (!script) return
    const seed = Math.floor(Math.random() * 2 ** 31)
    const items = orderItems(script, seed)
    const settings = getRecognitionSettings()
    run.current = {
      schema: LIVE_TEST_SCHEMA, id: crypto.randomUUID(), scriptId: script.id, scriptTitle: script.title, mode: script.mode, seed,
      signer: signer.trim(), notes: notes.trim(), startedAt: new Date().toISOString(), finishedAt: null, appVersion: __APP_VERSION__,
      model: script.mode === 'fingerspelling' ? LIVE_FINGERSPELLING_MODEL : LIVE_CONVERSATION_MODEL,
      settings: { minimumConfidence: settings.minimumConfidence, acceptanceMs: settings.acceptanceMs },
      items: [],
    }
    if (capture.running || capture.loading) capture.stop()
    setMode(script.mode)
    setOrder(items)
    commit(items.map(entry => ({ itemId: entry.id, kind: entry.kind, prompt: entry.prompt, expected: entry.expected,
      captions: [], durationMs: 0, skipped: false, redos: 0 })))
    indexRef.current = 0
    setIndex(0)
    setPaused(false)
    promptAt.current = performance.now()
    setPhase('running')
  }

  function togglePause() {
    if (paused) { promptAt.current = performance.now(); setPaused(false) }
    else { clearAdvance(); capture.stop(); setPaused(true) }
  }

  async function importRun(file: File) {
    const parsed = parseRunFile(await file.text())
    setImported(parsed)
    setCompareId(parsed ? `file:${parsed.id}` : '')
  }

  const summary = useMemo(() => (shown ? summarizeRun(shown) : null), [shown])
  const others = runs.filter(saved => shown && saved.id !== shown.id && saved.scriptId === shown.scriptId)
  const baseline = compareId.startsWith('file:') ? imported : runs.find(saved => saved.id === compareId) ?? null
  const comparison = shown && baseline ? compareRuns(baseline, shown) : null
  const selectedScript = scriptById(scriptId)!

  return (
    <div className="mx-auto max-w-[1500px] space-y-4">
      <PageHeader title="Live test run"
        description="Measure Live recognition end to end: the signer follows a script, and every caption is scored against what was asked." />

      <div className="grid gap-4 min-[1100px]:grid-cols-[5fr_4fr]">
        <div className="space-y-4">
          <CameraPanel feed={feed} countdown={capture.countdown} />
          <p className="text-sm text-text-2">
            Recognition: <span className="font-semibold text-ink">{capture.running ? 'running' : capture.loading ? 'loading…' : paused ? 'paused' : 'stopped'}</span>
            {' · '}{capture.status}
            {capture.error && <span className="text-danger"> · {capture.error}</span>}
            {capture.error && phase === 'running' && !paused && (
              <Button type="button" size="sm" variant="danger" className="ml-2" onClick={() => void capture.start()}>Try again</Button>
            )}
            {phase === 'running' && feed.cameraReady && !feed.poseDetected && <span> · Keep both shoulders in view to start.</span>}
          </p>
        </div>

        <div className="space-y-4">
          {phase === 'setup' && (
            <Card className="space-y-4">
              <h2 className="text-lg font-semibold">New test run</h2>
              <fieldset className="space-y-2">
                <legend className="text-sm font-semibold">Script</legend>
                {LIVE_TEST_SCRIPTS.map(script => (
                  <label key={script.id} className={`flex cursor-pointer gap-3 rounded-lg border p-3 ${scriptId === script.id ? 'border-signal bg-signal-light' : 'border-border'}`}>
                    <input type="radio" name="script" value={script.id} checked={scriptId === script.id} onChange={() => setScriptId(script.id)} />
                    <span>
                      <span className="block font-semibold">{script.title} <span className="text-sm font-normal text-text-2">· {script.items.length} items · {script.mode}</span></span>
                      <span className="block text-sm text-text-2">{script.description}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
              <label className="block text-sm">
                <span className="font-semibold">Signer code</span>
                <input value={signer} onChange={event => setSigner(event.currentTarget.value)} placeholder="e.g. P1 or U3 — a code, not a name"
                  className="mt-1 block w-full rounded-lg border border-border px-3 py-2" />
              </label>
              <label className="block text-sm">
                <span className="font-semibold">Notes</span>
                <input value={notes} onChange={event => setNotes(event.currentTarget.value)} placeholder="Lighting, camera, anything unusual"
                  className="mt-1 block w-full rounded-lg border border-border px-3 py-2" />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={autoAdvance} onChange={event => setAutoAdvance(event.currentTarget.checked)} />
                Move on automatically when the captions are exactly right
              </label>
              <p className="text-sm text-text-2">
                Model: <span className="font-mono">{selectedScript.mode === 'fingerspelling' ? LIVE_FINGERSPELLING_MODEL : LIVE_CONVERSATION_MODEL}</span>
                {' · '}minimum confidence {getRecognitionSettings().minimumConfidence}% · acceptance {getRecognitionSettings().acceptanceMs} ms (Settings → Recognition)
              </p>
              <Button type="button" variant="primary" disabled={!feed.cameraReady} onClick={startRun}>
                <Play size={16} aria-hidden="true" />Start test run
              </Button>
              {!feed.cameraReady && <p className="text-sm text-text-2">Waiting for the camera…</p>}
            </Card>
          )}

          {phase === 'running' && item && result && (
            <Card className="space-y-4">
              <div className="flex items-center justify-between text-sm text-text-2">
                <span>Item {index + 1} of {order.length} · {item.kind}</span>
                <span>{scriptById(run.current?.scriptId ?? '')?.title}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded bg-sky" role="progressbar" aria-label="Test progress"
                aria-valuemin={0} aria-valuemax={order.length} aria-valuenow={index}>
                <span className="block h-full bg-signal" style={{ width: `${(index / order.length) * 100}%` }} />
              </div>
              <p className="font-display text-3xl font-bold leading-tight" aria-live="polite">{item.prompt}</p>
              {idleLeft !== null && <p className="text-lg font-semibold text-amber-dark">{idleLeft} s left — keep not signing</p>}
              <div>
                <h3 className="text-sm font-semibold">Captions for this item</h3>
                <div className="mt-2 flex min-h-10 flex-wrap gap-2" aria-live="polite">
                  {result.captions.length === 0 && <span className="text-sm text-text-2">None yet</span>}
                  {result.captions.map((caption, i) => {
                    const right = item.expected[i] === caption.label
                    return <span key={caption.requestId} className={`rounded-md px-2.5 py-1 font-mono text-sm ${right ? 'bg-success-light text-success-dark' : 'bg-danger-light text-danger'}`}>
                      {caption.label} {(caption.score * 100).toFixed(0)}%
                    </span>
                  })}
                </div>
                {item.expected.length > 0 && <p className="mt-1 text-xs text-text-2">Expected: <span className="font-mono">{item.expected.join(' ')}</span></p>}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="primary" onClick={next}><StepForward size={16} aria-hidden="true" />Next (Enter)</Button>
                <Button type="button" onClick={redo}><RotateCcw size={16} aria-hidden="true" />Redo (R)</Button>
                <Button type="button" onClick={skip}><SkipForward size={16} aria-hidden="true" />Skip (S)</Button>
                <Button type="button" onClick={togglePause}>{paused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}{paused ? 'Resume' : 'Pause'}</Button>
                <Button type="button" variant="danger" onClick={finishNow}>Finish now</Button>
              </div>
              <p className="text-xs text-text-2">Redo clears this item's captions (for a false start). Skip leaves it out of the scores (the signer doesn't know the sign). Finish now scores this item and leaves the rest out.</p>
            </Card>
          )}

          {phase === 'results' && shown && summary && (
            <Card className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">{shown.scriptTitle} · {shown.signer || 'no signer code'}</h2>
                  <p className="text-sm text-text-2">{new Date(shown.startedAt).toLocaleString()} · <span className="font-mono">{shown.model}</span> · v{shown.appVersion}</p>
                </div>
                <div className="flex gap-2">
                  <Button type="button" size="sm" onClick={() => download(fileName(shown, 'json'), JSON.stringify(shown, null, 2), 'application/json')}><Download size={14} aria-hidden="true" />JSON</Button>
                  <Button type="button" size="sm" onClick={() => download(fileName(shown, 'csv'), runToCsv(shown), 'text/csv')}><Download size={14} aria-hidden="true" />CSV</Button>
                  <Button type="button" size="sm" variant="primary" onClick={() => setPhase('setup')}>New run</Button>
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[
                  ['Exactly right', `${percent(summary.exactRate)} (${summary.exact}/${summary.scored})`],
                  ['First caption right', percent(summary.firstCorrectRate)],
                  ['Error rate (S+D+I)/N', percent(summary.errorRate)],
                  ['Errors', `${summary.substitutions} wrong · ${summary.deletions} missed · ${summary.insertions} extra`],
                  ['Time to caption', `median ${seconds(summary.responseMedianMs)} · p90 ${seconds(summary.responseP90Ms)}`],
                  ['False captions (not signing)', summary.idleSeconds > 0 ? `${summary.idleFalseCaptions} in ${summary.idleSeconds.toFixed(0)} s · ${summary.idleFalsePerMinute?.toFixed(2)}/min` : '—'],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg bg-sky px-3 py-2">
                    <dt className="text-xs font-semibold text-text-2">{label}</dt>
                    <dd className="text-base font-semibold text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
              {summary.skipped > 0 && <p className="text-sm text-text-2">{summary.skipped} skipped item(s) are left out of the rates.</p>}
              <p className="text-xs text-text-2">Time to caption runs from the prompt to the caption that completed the item, so it includes the signer reading the prompt and signing.</p>

              <section>
                <h3 className="font-semibold">Compare with an earlier run</h3>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <select aria-label="Earlier run to compare with" value={compareId} onChange={event => setCompareId(event.currentTarget.value)}
                    className="rounded-lg border border-border px-2 py-1.5 text-sm">
                    <option value="">Choose a run…</option>
                    {others.map(saved => <option key={saved.id} value={saved.id}>{new Date(saved.startedAt).toLocaleString()} · {saved.signer || '—'} · {saved.model}</option>)}
                    {imported && <option value={`file:${imported.id}`}>From file: {new Date(imported.startedAt).toLocaleString()} · {imported.signer || '—'}</option>}
                  </select>
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border px-2 py-1.5 text-sm">
                    <Upload size={14} aria-hidden="true" />Open a run file
                    <input type="file" accept="application/json,.json" className="sr-only" onChange={event => { const file = event.currentTarget.files?.[0]; if (file) void importRun(file) }} />
                  </label>
                </div>
                {compareId.startsWith('file:') && !imported && <p className="mt-1 text-sm text-danger">That file is not a Live test run.</p>}
                {comparison && (
                  <div className="mt-2 space-y-1 text-sm">
                    <p>Exactly right {signed(comparison.exactRate, v => `${(v * 100).toFixed(1)} pts`)} · error rate {signed(comparison.errorRate, v => `${(v * 100).toFixed(1)} pts`)} · median time {signed(comparison.responseMedianMs, v => `${(v / 1000).toFixed(2)} s`)} · false captions {signed(comparison.idleFalsePerMinute, v => `${v.toFixed(2)}/min`)}</p>
                    <p><span className="font-semibold text-success-dark">Now right ({comparison.fixed.length}):</span> {comparison.fixed.join(', ') || '—'}</p>
                    <p><span className="font-semibold text-danger">Now wrong ({comparison.broke.length}):</span> {comparison.broke.join(', ') || '—'}</p>
                  </div>
                )}
              </section>

              {summary.confusions.length > 0 && (
                <section>
                  <h3 className="font-semibold">Most common mix-ups</h3>
                  <ul className="mt-1 columns-2 text-sm">
                    {summary.confusions.slice(0, 20).map(pair => <li key={`${pair.expected}-${pair.got}`}><span className="font-mono">{pair.expected} → {pair.got}</span> · {pair.count}</li>)}
                  </ul>
                </section>
              )}
              {summary.falseLabels.length > 0 && (
                <section>
                  <h3 className="font-semibold">Captioned while not signing</h3>
                  <p className="mt-1 text-sm">{summary.falseLabels.map(f => `${f.label} ×${f.count}`).join(', ')}</p>
                </section>
              )}
              <section>
                <h3 className="font-semibold">Every item</h3>
                <div className="mt-1 max-h-[420px] overflow-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="sticky top-0 bg-white"><tr><th className="py-1 pr-2">#</th><th className="pr-2">Asked</th><th className="pr-2">Captioned</th><th className="pr-2">Result</th><th>Time</th></tr></thead>
                    <tbody>
                      {shown.items.map((entry, i) => {
                        const score = scoreItem(entry)
                        const verdict = entry.skipped ? 'skipped' : entry.kind === 'idle' ? (entry.captions.length ? `${entry.captions.length} false` : 'clean') : score.exact ? 'right' : 'wrong'
                        return (
                          <tr key={entry.itemId} className="border-t border-border">
                            <td className="py-1 pr-2 text-text-2">{i + 1}</td>
                            <td className="pr-2 font-mono">{entry.expected.join(' ') || '(not signing)'}</td>
                            <td className="pr-2 font-mono">{entry.captions.map(c => c.label).join(' ') || '—'}</td>
                            <td className={`pr-2 font-semibold ${verdict === 'right' || verdict === 'clean' ? 'text-success-dark' : verdict === 'skipped' ? 'text-text-2' : 'text-danger'}`}>{verdict}</td>
                            <td className="text-text-2">{seconds(score.responseMs)}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </Card>
          )}

          {phase !== 'running' && runs.length > 0 && (
            <Card className="space-y-2">
              <h2 className="flex items-center gap-2 text-lg font-semibold"><ClipboardCheck size={18} aria-hidden="true" />Saved runs</h2>
              <p className="text-xs text-text-2">Kept in this browser (the newest 50). Download JSON to keep a run.</p>
              <ul className="divide-y divide-border">
                {runs.map(saved => {
                  const s = summarizeRun(saved)
                  return (
                    <li key={saved.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                      <span className="min-w-0 flex-1">
                        <span className="font-semibold">{saved.scriptTitle}</span> · {saved.signer || '—'} · {new Date(saved.startedAt).toLocaleString()}
                        <span className="block text-text-2">{saved.scriptId === 'idle' ? `${s.idleFalseCaptions} false captions` : `${percent(s.exactRate)} right · error ${percent(s.errorRate)}`}</span>
                      </span>
                      <Button type="button" size="sm" onClick={() => { setShown(saved); setCompareId(''); setPhase('results') }}>View</Button>
                      <Button type="button" size="sm" variant="danger" aria-label={`Delete run from ${new Date(saved.startedAt).toLocaleString()}`}
                        onClick={() => { setRuns(deleteRun(localStorage, saved.id)); if (shown?.id === saved.id) { setShown(null); setPhase('setup') } }}>
                        <Trash2 size={14} aria-hidden="true" />
                      </Button>
                    </li>
                  )
                })}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
