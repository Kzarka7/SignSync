const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const load = require('../scripts/loadTypeScript.cjs')

const { pageTitle } = load('src/services/pageTitle.ts')

// WCAG relative luminance contrast ratio.
function contrast(a, b) {
  const lum = hex => {
    const [r, g, bl] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl
  }
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

// Resolves the semantic color tokens in src/styles/tokens.css to hex, for the
// default theme or with the html.high-contrast override applied.
function themeColors(highContrast = false) {
  const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'styles', 'tokens.css'), 'utf8')
  const block = name => css.slice(css.indexOf(name), css.indexOf('}', css.indexOf(name)))
  const vars = text => Object.fromEntries([...text.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(m => [m[1], m[2].replace(/\/\*.*?\*\//g, '').trim()]))
  const env = { ...vars(block(':root')), ...(highContrast ? vars(block('html.high-contrast')) : {}) }
  const resolve = value => {
    const ref = value.match(/^var\(--([\w-]+)\)$/)
    if (ref) return resolve(env[ref[1]])
    return '#' + value.split(/\s+/).map(n => Number(n).toString(16).padStart(2, '0')).join('')
  }
  return Object.fromEntries(Object.keys(env).filter(k => k.startsWith('color-')).map(k => [k.slice(6), resolve(env[k])]))
}

for (const highContrast of [false, true]) {
  test(`text colors meet WCAG AA (4.5:1) on the light backgrounds they are used on${highContrast ? ' (high contrast)' : ''}`, () => {
    const c = themeColors(highContrast)
    const backgrounds = [c.surface, c.sky, c['signal-light'], c.muted]
    for (const fg of ['ink', 'text-2', 'signal', 'danger', 'success-dark', 'amber-dark', 'trust']) {
      for (const bg of backgrounds) {
        assert.ok(contrast(c[fg], bg) >= 4.5, `${fg} on ${bg}: ${contrast(c[fg], bg).toFixed(2)}`)
      }
    }
    // Text on tinted surfaces and white text on the primary and destructive buttons.
    for (const [fg, bg] of [['signal-ink', 'signal-light'], ['signal-ink', 'signal-light-hover'], ['success-dark', 'success-light'],
      ['amber-dark', 'amber-light'], ['danger-ink', 'danger-light'], ['surface', 'signal'], ['surface', 'signal-hover'],
      ['surface', 'danger'], ['surface', 'danger-hover'], ['on-trust', 'trust'], ['on-trust-muted', 'trust'], ['on-trust-soft', 'trust-deep'],
      ['placeholder', 'surface']]) {
      assert.ok(contrast(c[fg], c[bg]) >= 4.5, `${fg} on ${bg}: ${contrast(c[fg], c[bg]).toFixed(2)}`)
    }
  })
}

test('components use color tokens, not raw hex values', () => {
  const root = path.join(__dirname, '..', 'src')
  const files = []
  const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).forEach(e => e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith('.tsx') && files.push(path.join(dir, e.name)))
  walk(root)
  const offenders = files.filter(f => /#[0-9a-fA-F]{6}|#[0-9a-fA-F]{3}/.test(fs.readFileSync(f, 'utf8')))
  assert.deepEqual(offenders.map(f => path.relative(root, f)), [])
})

test('every page has its own tab title', () => {
  assert.equal(pageTitle('/home'), 'Home · SignSync')
  assert.equal(pageTitle('/dashboard'), 'Dashboard · SignSync')
  assert.equal(pageTitle('/summary/abc'), 'Session summary · SignSync')
  assert.equal(pageTitle('/privacy'), 'Privacy and your data · SignSync')
  assert.equal(pageTitle('/nowhere'), 'SignSync')
})

test('user-facing controls all have an accessible name (scripts/auditA11y.cjs)', () => {
  const output = execFileSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'auditA11y.cjs')], { encoding: 'utf8' })
  assert.match(output, /No unlabeled controls found/)
})

test('app shell: skip link, one main landmark, labelled navigation', () => {
  const read = file => fs.readFileSync(path.join(__dirname, '..', 'src', file), 'utf8')
  assert.match(read('App.tsx'), /href="#main-content"/)
  assert.match(read('App.tsx'), /<main id="main-content"/)
  assert.match(read('components/layout/Sidebar.tsx'), /<nav aria-label=/)
  const pages = fs.readdirSync(path.join(__dirname, '..', 'src', 'pages'))
  for (const page of pages) assert.doesNotMatch(read(`pages/${page}`), /<main[\s>]/, `${page} must not add a second <main>`)
})
