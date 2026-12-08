import { LIVE_TEST_SCHEMA, type LiveTestRun } from './liveTestScoring'

// Saved Live test runs in this browser (developer data, like the Collector's).
// Export a run (JSON/CSV) to keep it: browser storage is not a backup.
export const LIVE_TEST_RUNS_KEY = 'signsync:live-test-runs'
export const MAX_SAVED_RUNS = 50

type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>

export function readRuns(storage: KeyValueStore): LiveTestRun[] {
  try {
    const value = JSON.parse(storage.getItem(LIVE_TEST_RUNS_KEY) ?? '[]')
    return Array.isArray(value) ? value.filter(run => run?.schema === LIVE_TEST_SCHEMA && Array.isArray(run.items)) : []
  } catch {
    return []
  }
}

// Newest first; replaces a run with the same id; keeps at most MAX_SAVED_RUNS.
export function saveRun(storage: KeyValueStore, run: LiveTestRun): LiveTestRun[] {
  const runs = [run, ...readRuns(storage).filter(saved => saved.id !== run.id)].slice(0, MAX_SAVED_RUNS)
  storage.setItem(LIVE_TEST_RUNS_KEY, JSON.stringify(runs))
  return runs
}

export function deleteRun(storage: KeyValueStore, id: string): LiveTestRun[] {
  const runs = readRuns(storage).filter(saved => saved.id !== id)
  storage.setItem(LIVE_TEST_RUNS_KEY, JSON.stringify(runs))
  return runs
}

// A run read back from an exported JSON file (to compare with a run from another PC).
export function parseRunFile(text: string): LiveTestRun | null {
  try {
    const run = JSON.parse(text)
    return run?.schema === LIVE_TEST_SCHEMA && Array.isArray(run.items) && typeof run.id === 'string' ? run : null
  } catch {
    return null
  }
}
