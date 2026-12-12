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

// A fixed string in a given language, whatever the interface language is
// (quick phrases follow the reply language on Live).
export function inLanguage(language: Language, key: string): string {
  return language === 'fil' ? (FIL[key] ?? key) : key
}

// How a quick phrase reads on screen: in Filipino when it was sent in
// Filipino or the interface is Filipino. The stored text stays English,
// because the avatar signs the English words.
export function phraseText(text: string, language?: Language): string {
  return inLanguage(language === 'fil' || current === 'fil' ? 'fil' : 'en', text)
}

export function t(key: string, params?: Record<string, string | number>): string {
  const text = current === 'fil' ? (FIL[key] ?? key) : key
  if (!params) return text
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match))
}
