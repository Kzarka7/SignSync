import { create } from 'zustand'
import { readAppPreferences, writeAppPreferences, type AppPreferences } from '../services/appPreferences'

export { DEFAULT_APP_PREFERENCES, type AppPreferences } from '../services/appPreferences'

interface AppSettingsState extends AppPreferences {
  update: (patch: Partial<AppPreferences>) => void
}

export const useAppSettings = create<AppSettingsState>((set, get) => ({
  ...readAppPreferences(),
  update: patch => {
    const { highContrast, largeText, developerMode, language, avatar3d, avatarSpeed, livePanelOpacity, touchKeyboard } = { ...get(), ...patch }
    const next = { highContrast, largeText, developerMode, language, avatar3d, avatarSpeed, livePanelOpacity, touchKeyboard }
    writeAppPreferences(next)
    set(next)
  },
}))
