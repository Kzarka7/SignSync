// Display and developer settings that the app applies right away, kept in
// localStorage on this device. (The old General card - theme, language,
// avatar speed, auto-save - was never wired up and has been removed.)
export const APP_SETTINGS_KEY = 'daloy:app-settings'

export interface AppPreferences {
  highContrast: boolean
  largeText: boolean
  // Shows Recognition Lab and Dataset Collector in the sidebar.
  developerMode: boolean
}

export const DEFAULT_APP_PREFERENCES: AppPreferences = { highContrast: false, largeText: false, developerMode: false }

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function readAppPreferences(store: Storage | null = storage()): AppPreferences {
  try {
    const saved = JSON.parse(store?.getItem(APP_SETTINGS_KEY) ?? '{}')
    const pick = (key: keyof AppPreferences) => typeof saved?.[key] === 'boolean' ? saved[key] : DEFAULT_APP_PREFERENCES[key]
    return { highContrast: pick('highContrast'), largeText: pick('largeText'), developerMode: pick('developerMode') }
  } catch {
    return { ...DEFAULT_APP_PREFERENCES }
  }
}

export function writeAppPreferences(preferences: AppPreferences, store: Storage | null = storage()) {
  try {
    store?.setItem(APP_SETTINGS_KEY, JSON.stringify(preferences))
  } catch {
    // Not fatal - the setting still applies until the page reloads.
  }
}
