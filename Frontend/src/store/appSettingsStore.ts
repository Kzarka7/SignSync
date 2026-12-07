import { create } from 'zustand'
import { readAppPreferences, writeAppPreferences, type AppPreferences } from '../services/appPreferences'

export { DEFAULT_APP_PREFERENCES, type AppPreferences } from '../services/appPreferences'

interface AppSettingsState extends AppPreferences {
  update: (patch: Partial<AppPreferences>) => void
}

export const useAppSettings = create<AppSettingsState>((set, get) => ({
  ...readAppPreferences(),
  update: patch => {
    const { highContrast, largeText, developerMode } = { ...get(), ...patch }
    const next = { highContrast, largeText, developerMode }
    writeAppPreferences(next)
    set(next)
  },
}))
