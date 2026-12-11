const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const load = require('../scripts/loadTypeScript.cjs')

const i18n = load('src/i18n/index.ts')
const { FIL } = load('src/i18n/fil.ts')

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
    entry.isDirectory() ? walk(path.join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [path.join(dir, entry.name)] : [])
}

// Every literal t('...') key in the app.
function literalKeys() {
  const keys = new Map()
  for (const file of walk('src')) {
    if (/[\/]i18n[\/]/.test(file)) continue
    const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true,
      file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
    const visit = node => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 't'
        && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) keys.set(node.arguments[0].text, file)
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  return keys
}

// Strings that reach t() through a variable: list labels, advice, categories.
function dynamicKeys() {
  const fromFile = (file, pattern) => [...fs.readFileSync(file, 'utf8').matchAll(pattern)].map(m => m[1])
  const catalog = load('src/services/signs/signCatalog.ts')
  return [
    ...fromFile('src/services/landmarks/cameraCheck.ts', /'([A-Z][^']+\.)'/g),
    ...fromFile('src/components/session-setup/CameraCheckCard.tsx', /: '([A-Z][a-z]+)'/g),
    ...fromFile('src/components/layout/Sidebar.tsx', /label: "([^"]+)"/g),
    ...fromFile('src/components/settings/SettingsNav.tsx', /label: '([^']+)'/g),
    ...fromFile('src/services/pageTitle.ts', /, '([^']+)'\]/g),
    ...fromFile('src/components/live/LiveStatusLine.tsx', /(?:label|value): '([^']+)'/g),
    ...fromFile('src/components/live/LiveStatusLine.tsx', /\? '([A-Z][^']+)'/g),
    ...fromFile('src/components/live/LiveStatusLine.tsx', /: '([A-Z][^']+)'/g),
    ...fromFile('src/components/session-setup/DeviceReadinessCard.tsx', /label: '([^']+)'/g),
    ...fromFile('src/components/session-setup/DeviceReadinessCard.tsx', /: '([A-Z][^']+\.)'/g),
    ...fromFile('src/utils/confidence.ts', /(?:sure|unsure|low): '([A-Z][^']+)'/g),
    ...fromFile('src/utils/confidence.ts', /: '([A-Z][a-z]+ recognition|Translation)'/g),
    'Camera', 'Microphone', 'Speaker',
    ...fromFile('src/components/session-setup/ConversationTypeSelector.tsx', /label: '([^']+)'/g),
    ...fromFile('src/types/conversation.ts', /: '([A-Z][a-z]+)'/g),
    ...fromFile('src/pages/FAQPage.tsx', /(?:title|description): '(.+?)'(?= ?[,}])/g)
      .map(s => s.split(String.fromCharCode(92) + 'u2019').join('’').split(String.fromCharCode(92) + 'u2014').join('—')),
    ...catalog.SIGN_CATEGORIES.map(c => c.title), 'Alphabet A–Z',
    'tracking', 'ready', 'offline', 'warning', 'listening', 'online', 'checking', 'English', 'Filipino',
  ]
}

const placeholders = text => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort()

test('every interface string has a Filipino translation', () => {
  const missing = []
  for (const [key, file] of literalKeys()) if (!(key in FIL)) missing.push(`${key}  (${path.basename(file)})`)
  for (const key of dynamicKeys()) if (!(key in FIL)) missing.push(`${key}  (dynamic)`)
  assert.deepEqual(missing, [], `Missing Filipino text:\n${missing.join('\n')}`)
})

test('translations keep the same {placeholders} and are not empty', () => {
  for (const [key, value] of Object.entries(FIL)) {
    assert.ok(value.trim().length > 0, key)
    assert.deepEqual(placeholders(value), placeholders(key), `Placeholders differ for "${key}"`)
  }
})

test('t() fills placeholders, falls back to English, and switches language', () => {
  i18n.setLanguage('en')
  assert.equal(i18n.t('Recognized {sign}. Well done!', { sign: 'HELLO' }), 'Recognized HELLO. Well done!')
  assert.equal(i18n.locale(), undefined)
  i18n.setLanguage('fil')
  assert.equal(i18n.t('Recognized {sign}. Well done!', { sign: 'HELLO' }), 'Nakilala ang HELLO. Magaling!')
  assert.equal(i18n.t('A string nobody translated'), 'A string nobody translated')
  assert.equal(i18n.locale(), 'fil-PH')
  i18n.setLanguage('en')
})

test('no HTML entities leaked into keys', () => {
  for (const key of literalKeys().keys()) assert.ok(!/&[a-z]+;/.test(key), key)
})
