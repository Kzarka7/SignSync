import type { LiveTestItemKind, LiveTestMode } from './liveTestScripts'

// Scoring for the Live test run: what was asked (expected labels) against
// what Live captioned, per item and for the whole run. Pure, so the numbers
// in the paper can be re-derived from an exported run.

export const LIVE_TEST_SCHEMA = 'signsync-live-test/v1'

export interface Caption {
  label: string
  score: number
  // ms since the item's prompt was shown.
  atMs: number
  requestId: string
}

export interface ItemResult {
  itemId: string
  kind: LiveTestItemKind
  prompt: string
  expected: string[]
  captions: Caption[]
  // How long the item was on screen.
  durationMs: number
  skipped: boolean
  redos: number
}

export interface LiveTestRun {
  schema: typeof LIVE_TEST_SCHEMA
  id: string
  scriptId: string
  scriptTitle: string
  mode: LiveTestMode
  seed: number
  signer: string
  notes: string
  startedAt: string
  finishedAt: string | null
  appVersion: string
  model: string
  settings: { minimumConfidence: number; acceptanceMs: number }
  items: ItemResult[]
}

export type AlignmentOp =
  | { op: 'match'; expected: string; got: string }
  | { op: 'sub'; expected: string; got: string }
  | { op: 'del'; expected: string }
  | { op: 'ins'; got: string }

// Edit-distance alignment (as in word error rate): matches, substitutions,
// deletions (asked, not captioned) and insertions (captioned, not asked).
export function align(expected: readonly string[], got: readonly string[]): AlignmentOp[] {
  const n = expected.length, m = got.length
  const cost: number[][] = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)))
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      cost[i][j] = Math.min(
        cost[i - 1][j - 1] + (expected[i - 1] === got[j - 1] ? 0 : 1),
        cost[i - 1][j] + 1,
        cost[i][j - 1] + 1,
      )
    }
  }
  const ops: AlignmentOp[] = []
  let i = n, j = m
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && cost[i][j] === cost[i - 1][j - 1] + (expected[i - 1] === got[j - 1] ? 0 : 1)) {
      ops.push(expected[i - 1] === got[j - 1]
        ? { op: 'match', expected: expected[i - 1], got: got[j - 1] }
        : { op: 'sub', expected: expected[i - 1], got: got[j - 1] })
      i--; j--
    } else if (i > 0 && cost[i][j] === cost[i - 1][j] + 1) {
      ops.push({ op: 'del', expected: expected[i - 1] }); i--
    } else {
      ops.push({ op: 'ins', got: got[j - 1] }); j--
    }
  }
  return ops.reverse()
}

export interface ItemScore {
  exact: boolean
  // Single-sign items: the first caption was the asked sign.
  firstCorrect: boolean
  matches: number
  substitutions: number
  deletions: number
  insertions: number
  // ms from the prompt to the caption that completed the item correctly.
  responseMs: number | null
  ops: AlignmentOp[]
}

export function scoreItem(item: ItemResult): ItemScore {
  const got = item.captions.map(caption => caption.label)
  const ops = align(item.expected, got)
  const count = (op: AlignmentOp['op']) => ops.filter(o => o.op === op).length
  const exact = got.length === item.expected.length && got.every((label, index) => label === item.expected[index])
  let responseMs: number | null = null
  if (item.expected.length > 0) {
    // The caption at which the expected sequence was first complete, in order.
    let next = 0
    for (const caption of item.captions) {
      if (caption.label === item.expected[next]) next++
      if (next === item.expected.length) { responseMs = caption.atMs; break }
    }
  }
  return {
    exact,
    firstCorrect: item.expected.length > 0 && got[0] === item.expected[0],
    matches: count('match'), substitutions: count('sub'), deletions: count('del'), insertions: count('ins'),
    responseMs, ops,
  }
}

export function percentile(values: readonly number[], fraction: number): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(fraction * sorted.length) - 1))
  return sorted[index]
}

export interface LabelStats {
  label: string
  attempts: number
  exact: number
  captionedAs: Record<string, number>
}

export interface RunSummary {
  items: number
  scored: number
  skipped: number
  exact: number
  exactRate: number | null
  // Single-sign / single-letter items whose first caption was right.
  firstCorrectRate: number | null
  // (substitutions + deletions + insertions) / expected labels, over scored non-idle items.
  errorRate: number | null
  substitutions: number
  deletions: number
  insertions: number
  expectedLabels: number
  responseMedianMs: number | null
  responseP90Ms: number | null
  idleSeconds: number
  idleFalseCaptions: number
  idleFalsePerMinute: number | null
  labels: LabelStats[]
  confusions: { expected: string; got: string; count: number }[]
  falseLabels: { label: string; count: number }[]
}

const ratio = (part: number, whole: number) => (whole > 0 ? part / whole : null)

export function summarizeRun(run: Pick<LiveTestRun, 'items'>): RunSummary {
  const scored = run.items.filter(item => !item.skipped && item.kind !== 'idle')
  const idle = run.items.filter(item => !item.skipped && item.kind === 'idle')
  const scores = scored.map(item => ({ item, score: scoreItem(item) }))
  const single = scores.filter(({ item }) => item.expected.length === 1)
  const sum = (key: 'substitutions' | 'deletions' | 'insertions') => scores.reduce((total, { score }) => total + score[key], 0)
  const expectedLabels = scored.reduce((total, item) => total + item.expected.length, 0)
  const substitutions = sum('substitutions'), deletions = sum('deletions'), insertions = sum('insertions')
  const responses = scores.filter(({ score }) => score.exact && score.responseMs !== null).map(({ score }) => score.responseMs as number)

  const labels = new Map<string, LabelStats>()
  const confusions = new Map<string, { expected: string; got: string; count: number }>()
  const falseLabels = new Map<string, number>()
  for (const { item, score } of scores) {
    if (item.expected.length === 1) {
      const label = item.expected[0]
      const stats = labels.get(label) ?? { label, attempts: 0, exact: 0, captionedAs: {} }
      stats.attempts++
      if (score.exact) stats.exact++
      for (const caption of item.captions) stats.captionedAs[caption.label] = (stats.captionedAs[caption.label] ?? 0) + 1
      labels.set(label, stats)
    }
    for (const op of score.ops) {
      if (op.op === 'sub') {
        const key = `${op.expected}\u0000${op.got}`
        const pair = confusions.get(key) ?? { expected: op.expected, got: op.got, count: 0 }
        pair.count++
        confusions.set(key, pair)
      }
    }
  }
  let idleFalseCaptions = 0
  for (const item of idle) {
    idleFalseCaptions += item.captions.length
    for (const caption of item.captions) falseLabels.set(caption.label, (falseLabels.get(caption.label) ?? 0) + 1)
  }
  const idleSeconds = idle.reduce((total, item) => total + item.durationMs, 0) / 1000
  const exact = scores.filter(({ score }) => score.exact).length

  return {
    items: run.items.length,
    scored: scored.length,
    skipped: run.items.filter(item => item.skipped).length,
    exact,
    exactRate: ratio(exact, scored.length),
    firstCorrectRate: ratio(single.filter(({ score }) => score.firstCorrect).length, single.length),
    errorRate: ratio(substitutions + deletions + insertions, expectedLabels),
    substitutions, deletions, insertions, expectedLabels,
    responseMedianMs: percentile(responses, 0.5),
    responseP90Ms: percentile(responses, 0.9),
    idleSeconds,
    idleFalseCaptions,
    idleFalsePerMinute: idleSeconds > 0 ? idleFalseCaptions / (idleSeconds / 60) : null,
    labels: [...labels.values()].sort((a, b) => a.exact / a.attempts - b.exact / b.attempts || a.label.localeCompare(b.label)),
    confusions: [...confusions.values()].sort((a, b) => b.count - a.count || a.expected.localeCompare(b.expected)),
    falseLabels: [...falseLabels].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
  }
}

export interface RunComparison {
  exactRate: number | null
  errorRate: number | null
  responseMedianMs: number | null
  idleFalsePerMinute: number | null
  // Single-sign items right in `after` but not in `before`, and the reverse.
  fixed: string[]
  broke: string[]
}

const delta = (after: number | null, before: number | null) => (after === null || before === null ? null : after - before)

export function compareRuns(before: Pick<LiveTestRun, 'items'>, after: Pick<LiveTestRun, 'items'>): RunComparison {
  const a = summarizeRun(before), b = summarizeRun(after)
  const right = (summary: RunSummary) => new Set(summary.labels.filter(stats => stats.exact === stats.attempts).map(stats => stats.label))
  const tried = (summary: RunSummary) => new Set(summary.labels.map(stats => stats.label))
  const rightBefore = right(a), rightAfter = right(b), triedBoth = [...tried(a)].filter(label => tried(b).has(label))
  return {
    exactRate: delta(b.exactRate, a.exactRate),
    errorRate: delta(b.errorRate, a.errorRate),
    responseMedianMs: delta(b.responseMedianMs, a.responseMedianMs),
    idleFalsePerMinute: delta(b.idleFalsePerMinute, a.idleFalsePerMinute),
    fixed: triedBoth.filter(label => !rightBefore.has(label) && rightAfter.has(label)).sort(),
    broke: triedBoth.filter(label => rightBefore.has(label) && !rightAfter.has(label)).sort(),
  }
}

const csvCell = (value: string | number | boolean | null) => {
  const text = value === null ? '' : String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

// One row per item, for spreadsheets and the paper's tables.
export function runToCsv(run: LiveTestRun): string {
  const header = ['run', 'script', 'signer', 'model', 'index', 'item', 'kind', 'expected', 'captioned', 'scores',
    'exact', 'substitutions', 'deletions', 'insertions', 'response_ms', 'duration_ms', 'skipped', 'redos']
  const rows = run.items.map((item, index) => {
    const score = scoreItem(item)
    return [run.id, run.scriptId, run.signer, run.model, index + 1, item.itemId, item.kind, item.expected.join(' '),
      item.captions.map(caption => caption.label).join(' '), item.captions.map(caption => caption.score.toFixed(3)).join(' '),
      item.kind === 'idle' ? null : score.exact, score.substitutions, score.deletions, score.insertions,
      score.responseMs === null ? null : Math.round(score.responseMs), Math.round(item.durationMs), item.skipped, item.redos]
  })
  return [header, ...rows].map(row => row.map(csvCell).join(',')).join('\n') + '\n'
}
