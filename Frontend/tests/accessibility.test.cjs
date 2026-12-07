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

function themeColors() {
  const source = fs.readFileSync(path.join(__dirname, '..', 'tailwind.config.js'), 'utf8')
  return Object.fromEntries([...source.matchAll(/'?([\w-]+)'?: '(#[0-9A-Fa-f]{6})'/g)].map(m => [m[1], m[2]]))
}

test('text colors meet WCAG AA (4.5:1) on the light backgrounds they are used on', () => {
  const c = themeColors()
  const backgrounds = ['#FFFFFF', c.sky, c['signal-light']]
  for (const fg of ['ink', 'text-2', 'text-3', 'signal', 'danger', 'success-dark', 'amber-dark', 'trust']) {
    for (const bg of backgrounds) {
      assert.ok(contrast(c[fg], bg) >= 4.5, `${fg} on ${bg}: ${contrast(c[fg], bg).toFixed(2)}`)
    }
  }
  // White text on the primary and destructive buttons.
  assert.ok(contrast('#FFFFFF', c.signal) >= 4.5)
  assert.ok(contrast('#FFFFFF', c.danger) >= 4.5)
})

test('every page has its own tab title', () => {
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
