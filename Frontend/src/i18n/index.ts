import { FIL } from './fil'

// Interface language. English text is the key; Filipino comes from fil.ts.
// Kept free of React/zustand so services and tests can use t() directly.
// App.tsx calls setLanguage() from Settings → Display and remounts the
// pages when it changes, so every t() call re-renders in the new language.
export type Language = 'en' | 'fil'

let current: Language = 'en'

export function setLanguage(language: Language) {
  current = language
}

export function getLanguage(): Language {
  return current
}

// Locale for dates and numbers.
export const locale = () => (current === 'fil' ? 'fil-PH' : undefined)

export function t(key: string, params?: Record<string, string | number>): string {
  const text = current === 'fil' ? (FIL[key] ?? key) : key
  if (!params) return text
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match))
}
