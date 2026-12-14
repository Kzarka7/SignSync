// On-screen keyboard for touch-only PCs: the pure parts (which fields get it,
// layouts, and what each key does to a field's text). The panel itself is
// components/shared/TouchKeyboard.tsx.

// auto: opens when a field is tapped with a finger or pen, not with a mouse
// or Tab. always: opens for every text field. off: never.
export const TOUCH_KEYBOARD_MODES = ['auto', 'always', 'off'] as const
export type TouchKeyboardMode = (typeof TOUCH_KEYBOARD_MODES)[number]

export type KeyboardKind = 'text' | 'number'

const TEXT_TYPES = new Set(['', 'text', 'search', 'email', 'url', 'tel', 'password'])

interface FieldLike {
  tagName: string
  type?: string
  readOnly?: boolean
  disabled?: boolean
  getAttribute(name: string): string | null
}

// Which layout a focused element gets, or null for none.
// data-touch-keyboard="off" on a field (or inputmode="none" set by the page)
// keeps the keyboard away from it.
export function keyboardKindFor(element: FieldLike | null | undefined): KeyboardKind | null {
  if (!element || element.readOnly || element.disabled) return null
  if (element.getAttribute('data-touch-keyboard') === 'off') return null
  const tag = element.tagName.toUpperCase()
  if (tag === 'TEXTAREA') return 'text'
  if (tag !== 'INPUT') return null
  const type = (element.getAttribute('type') ?? '').toLowerCase()
  if (type === 'number') return 'number'
  if (!TEXT_TYPES.has(type)) return null
  const mode = (element.getAttribute('inputmode') ?? '').toLowerCase()
  if (mode === 'numeric' || mode === 'decimal') return 'number'
  return 'text'
}

// Text fields where a sentence starts capitalized, as on a phone.
export function autoCapitalizes(element: FieldLike): boolean {
  const cap = (element.getAttribute('autocapitalize') ?? '').toLowerCase()
  if (cap === 'off' || cap === 'none') return false
  if (element.tagName.toUpperCase() === 'TEXTAREA') return true
  const type = (element.getAttribute('type') ?? '').toLowerCase()
  return type === '' || type === 'text'
}

// True when the next letter starts a sentence: empty field, or after ". ", "! ", "? ".
export function startsSentence(value: string, caret: number): boolean {
  const before = value.slice(0, caret)
  return before.trim() === '' || /[.!?]\s+$/.test(before)
}

export interface Edit { value: string, caret: number }

// Puts text in place of the selection [start, end).
export function insertText(value: string, start: number, end: number, text: string): Edit {
  const a = clamp(Math.min(start, end), value.length), b = clamp(Math.max(start, end), value.length)
  return { value: value.slice(0, a) + text + value.slice(b), caret: a + text.length }
}

// Backspace: removes the selection, or the one character before the caret
// (a whole emoji or accented pair counts as one character).
export function deleteBackward(value: string, start: number, end: number): Edit {
  const a = clamp(Math.min(start, end), value.length), b = clamp(Math.max(start, end), value.length)
  if (a !== b) return { value: value.slice(0, a) + value.slice(b), caret: a }
  if (a === 0) return { value, caret: 0 }
  const before = [...value.slice(0, a)]
  before.pop()
  const kept = before.join('')
  return { value: kept + value.slice(a), caret: kept.length }
}

// Number pad typing on a number field: only digits, one leading minus and one
// decimal point are let through, so the field never gets a value it rejects.
export function numberPadInsert(buffer: string, key: string): string {
  if (/^\d$/.test(key)) return buffer + key
  if (key === '.') return buffer.includes('.') ? buffer : (buffer === '' || buffer === '-' ? buffer + '0.' : buffer + '.')
  if (key === '-') return buffer === '' ? '-' : buffer
  return buffer
}

function clamp(n: number, max: number) {
  return Math.max(0, Math.min(Number.isFinite(n) ? n : max, max))
}

// Long-press letters. ñ first: Filipino words need it most.
export const ACCENTS: Record<string, string[]> = {
  n: ['ñ'],
  a: ['á', 'à', 'â'],
  e: ['é', 'è', 'ê'],
  i: ['í', 'ì', 'î'],
  o: ['ó', 'ò', 'ô'],
  u: ['ú', 'ù', 'ü'],
}

export function accentsFor(letter: string, upper: boolean): string[] {
  const list = ACCENTS[letter.toLowerCase()] ?? []
  return upper ? list.map(c => c.toUpperCase()) : list
}

export const LETTER_ROWS = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm'],
]

export const SYMBOL_ROWS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['@', '#', '₱', '&', '-', '+', '(', ')', '/'],
  ['*', '"', "'", ':', ';', '!', '?', '%', '='],
]

export const NUMBER_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
]

// Two taps on Shift within this time lock capitals, as on a phone.
export const CAPS_LOCK_MS = 350
// Hold this long on a letter to see its accents.
export const LONG_PRESS_MS = 450
// Backspace held: first repeat after the delay, then one every interval.
export const REPEAT_DELAY_MS = 400
export const REPEAT_INTERVAL_MS = 70
