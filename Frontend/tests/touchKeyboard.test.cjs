const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const load = require('../scripts/loadTypeScript.cjs')

const kb = load('src/services/touchKeyboard.ts')
const prefs = load('src/services/appPreferences.ts')
// Loaded modules live in another realm: compare plain copies.
const same = (actual, expected) => assert.deepEqual(JSON.parse(JSON.stringify(actual)), expected)

function field(tagName, attrs = {}, extra = {}) {
  return { tagName, readOnly: false, disabled: false, ...extra, getAttribute: name => (name in attrs ? attrs[name] : null) }
}

test('the keyboard opens for text and number fields only', () => {
  assert.equal(kb.keyboardKindFor(field('INPUT')), 'text')
  assert.equal(kb.keyboardKindFor(field('INPUT', { type: 'search' })), 'text')
  assert.equal(kb.keyboardKindFor(field('TEXTAREA')), 'text')
  assert.equal(kb.keyboardKindFor(field('INPUT', { type: 'number' })), 'number')
  assert.equal(kb.keyboardKindFor(field('INPUT', { type: 'text', inputmode: 'decimal' })), 'number')
  for (const type of ['checkbox', 'radio', 'range', 'file', 'button', 'submit']) assert.equal(kb.keyboardKindFor(field('INPUT', { type })), null)
  assert.equal(kb.keyboardKindFor(field('BUTTON')), null)
  assert.equal(kb.keyboardKindFor(field('INPUT', {}, { readOnly: true })), null)
  assert.equal(kb.keyboardKindFor(field('TEXTAREA', {}, { disabled: true })), null)
  assert.equal(kb.keyboardKindFor(field('INPUT', { 'data-touch-keyboard': 'off' })), null)
  assert.equal(kb.keyboardKindFor(null), null)
})

test('typing replaces the selection and backspace removes one character', () => {
  same(kb.insertText('helo', 3, 3, 'l'), { value: 'hello', caret: 4 })
  same(kb.insertText('hello world', 6, 11, 'there'), { value: 'hello there', caret: 11 })
  same(kb.insertText('ab', 99, 99, 'c'), { value: 'abc', caret: 3 })
  same(kb.deleteBackward('hello', 5, 5), { value: 'hell', caret: 4 })
  same(kb.deleteBackward('hello', 0, 5), { value: '', caret: 0 })
  same(kb.deleteBackward('hello', 0, 0), { value: 'hello', caret: 0 })
  // An emoji is one character, not two halves.
  same(kb.deleteBackward('ok👍', 4, 4), { value: 'ok', caret: 2 })
})

test('sentences start with a capital where the field allows it', () => {
  assert.equal(kb.startsSentence('', 0), true)
  assert.equal(kb.startsSentence('Hi. ', 4), true)
  assert.equal(kb.startsSentence('Hi', 2), false)
  assert.equal(kb.startsSentence('Hi ', 3), false)
  assert.equal(kb.autoCapitalizes(field('INPUT')), true)
  assert.equal(kb.autoCapitalizes(field('INPUT', { type: 'search' })), false)
  assert.equal(kb.autoCapitalizes(field('INPUT', { autocapitalize: 'off' })), false)
  assert.equal(kb.autoCapitalizes(field('TEXTAREA')), true)
})

test('the number pad only builds numbers the field accepts', () => {
  const typed = keys => keys.reduce((text, key) => kb.numberPadInsert(text, key), '')
  assert.equal(typed(['1', '.', '5']), '1.5')
  assert.equal(typed(['.', '5']), '0.5')
  assert.equal(typed(['1', '.', '.', '2']), '1.2')
  assert.equal(typed(['-', '3']), '-3')
  assert.equal(typed(['3', '-']), '3')
})

test('held letters offer accents, ñ first', () => {
  same(kb.accentsFor('n', false), ['ñ'])
  same(kb.accentsFor('N', true), ['Ñ'])
  same(kb.accentsFor('q', false), [])
})

test('the keyboard setting is saved and bad values fall back to automatic', () => {
  const store = new Map()
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) }
  assert.equal(prefs.readAppPreferences(storage).touchKeyboard, 'auto')
  storage.setItem(prefs.APP_SETTINGS_KEY, JSON.stringify({ touchKeyboard: 'always' }))
  assert.equal(prefs.readAppPreferences(storage).touchKeyboard, 'always')
  storage.setItem(prefs.APP_SETTINGS_KEY, JSON.stringify({ touchKeyboard: 'sometimes' }))
  assert.equal(prefs.readAppPreferences(storage).touchKeyboard, 'auto')
})

test('the keyboard is on every page, Live included', () => {
  const app = fs.readFileSync('src/App.tsx', 'utf8')
  assert.match(app, /<TouchKeyboard mode=\{touchKeyboard\}/)
  assert.doesNotMatch(app, /<TouchKeyboard[^>]*disabled=/)
})
