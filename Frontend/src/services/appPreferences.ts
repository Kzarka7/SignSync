// Display and developer settings that the app applies right away, kept in
// localStorage on this device. (The old General card - theme, language,
// avatar speed, auto-save - was never wired up and has been removed.)
export const APP_SETTINGS_KEY = 'daloy:app-settings'

import { TOUCH_KEYBOARD_MODES, type TouchKeyboardMode } from './touchKeyboard'

export interface AppPreferences {
  highContrast: boolean
  largeText: boolean
  // Shows Recognition Lab and Dataset Collector in the sidebar.
  developerMode: boolean
  // Interface language (menus, Live, Setup, Summary, Learn, Settings).
  language: 'en' | 'fil'
  // 3D signing avatar on Live and Learn; off (or no WebGL) shows sign cards.
  avatar3d: boolean
  // Starting speed of the avatar's speed buttons on Live.
  avatarSpeed: AvatarSpeedSetting
  // How solid the floating panels on the Live stage are, in percent (100 = no see-through).
  livePanelOpacity: LivePanelOpacity
  // On-screen keyboard for touch screens (auto: opens on a finger tap).
  touchKeyboard: TouchKeyboardMode
}

export const AVATAR_SPEED_OPTIONS = [0.75, 1, 1.25] as const
export type AvatarSpeedSetting = (typeof AVATAR_SPEED_OPTIONS)[number]
export const LIVE_PANEL_OPACITY_OPTIONS = [100, 90, 80, 70] as const
export type LivePanelOpacity = (typeof LIVE_PANEL_OPACITY_OPTIONS)[number]

export const DEFAULT_APP_PREFERENCES: AppPreferences = { highContrast: false, largeText: false, developerMode: false, language: 'en', avatar3d: true, avatarSpeed: 1, livePanelOpacity: 90, touchKeyboard: 'auto' }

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
    const pick = (key: 'highContrast' | 'largeText' | 'developerMode' | 'avatar3d') => typeof saved?.[key] === 'boolean' ? saved[key] : DEFAULT_APP_PREFERENCES[key]
    return { highContrast: pick('highContrast'), largeText: pick('largeText'), developerMode: pick('developerMode'),
      language: saved?.language === 'fil' ? 'fil' : 'en', avatar3d: pick('avatar3d'),
      avatarSpeed: (AVATAR_SPEED_OPTIONS as readonly number[]).includes(saved?.avatarSpeed) ? saved.avatarSpeed : DEFAULT_APP_PREFERENCES.avatarSpeed,
      livePanelOpacity: (LIVE_PANEL_OPACITY_OPTIONS as readonly number[]).includes(saved?.livePanelOpacity) ? saved.livePanelOpacity : DEFAULT_APP_PREFERENCES.livePanelOpacity,
      touchKeyboard: (TOUCH_KEYBOARD_MODES as readonly string[]).includes(saved?.touchKeyboard) ? saved.touchKeyboard : DEFAULT_APP_PREFERENCES.touchKeyboard }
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
