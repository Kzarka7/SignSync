// Screenshots of the user pages (not the Lab or Collector) for the UI/UX work:
// default mode at 1366x768, 1920x1080 and 1024x768, plus Large text, High contrast
// and Filipino at 1366x768, each with a "-full" capture when the page is taller.
// Usage (dev servers running):  node scripts/captureScreens.mjs <outDir> <summarySessionId>
// Drives headless Edge through the DevTools protocol with a throwaway profile, so no
// browser, setting or history of the user's is touched. Live needs a running session
// and a camera, so /live shows Session setup here.
import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const [outDir, summaryId] = process.argv.slice(2)
if (!outDir || !summaryId) { console.error('Usage: node scripts/captureScreens.mjs <outDir> <summarySessionId>'); process.exit(2) }
const BASE = 'http://localhost:5173'
const EDGE = process.env.EDGE_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const PORT = 9337
const profile = join(tmpdir(), `signsync-shots-${Date.now()}`)

const pages = [
  // Live is left out: the owner keeps that page as it is until all phases are done.
  ['home', '/home'], ['dashboard', '/dashboard'], ['setup', '/setup'],
  ['summary', `/summary/${summaryId}`], ['history', '/history'], ['learn', '/learn'],
  ['faq', '/faq'], ['settings', '/settings'], ['privacy', '/privacy'],
]
const sizes = [[1366, 768], [1920, 1080], [1024, 768]]
const modes = [
  ['default', { highContrast: false, largeText: false, developerMode: false, language: 'en' }, sizes],
  ['large-text', { highContrast: false, largeText: true, developerMode: false, language: 'en' }, [[1366, 768]]],
  ['high-contrast', { highContrast: true, largeText: false, developerMode: false, language: 'en' }, [[1366, 768]]],
  ['filipino', { highContrast: false, largeText: false, developerMode: false, language: 'fil' }, [[1366, 768], [1024, 768]]],
  // Windows display scaling: 1920x1080 at 125 % and 150 %, 1366x768 at 125 % (CSS pixels).
  ['scaled', { highContrast: false, largeText: false, developerMode: false, language: 'en' }, [[1536, 864], [1280, 720], [1093, 614]]],
  ['large-text-small', { highContrast: false, largeText: true, developerMode: false, language: 'en' }, [[1024, 768]]],
]

const edge = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  '--no-first-run', '--no-default-browser-check', '--hide-scrollbars',
  'about:blank'], { stdio: 'ignore' })
const sleep = ms => new Promise(r => setTimeout(r, ms))

async function target() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()
      const page = list.find(t => t.type === 'page')
      if (page) return page.webSocketDebuggerUrl
    } catch {}
    await sleep(200)
  }
  throw new Error('Edge did not start')
}

const ws = new WebSocket(await target())
await new Promise(r => ws.addEventListener('open', r, { once: true }))
let id = 0
const waiting = new Map()
ws.addEventListener('message', e => {
  const msg = JSON.parse(e.data)
  if (msg.id && waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id) }
})
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const n = ++id
  waiting.set(n, m => m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result))
  ws.send(JSON.stringify({ id: n, method, params }))
})

async function go(path) {
  await send('Page.navigate', { url: BASE + path })
  // Wait for the page and its data (fonts, API calls) to settle.
  for (let i = 0; i < 40; i++) {
    const { result } = await send('Runtime.evaluate', { expression: 'document.readyState', returnByValue: true })
    if (result.value === 'complete') break
    await sleep(150)
  }
  await send('Runtime.evaluate', { expression: 'document.fonts.ready.then(() => true)', awaitPromise: true })
  await sleep(1500)
}

await send('Page.enable')
await send('Runtime.enable')
const report = []
try {
  for (const [mode, prefs, modeSizes] of modes) {
    await go('/dashboard')
    await send('Runtime.evaluate', { expression: `localStorage.setItem('daloy:app-settings', ${JSON.stringify(JSON.stringify(prefs))})` })
    for (const [w, h] of modeSizes) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
      const dir = join(outDir, mode, `${w}x${h}`)
      mkdirSync(dir, { recursive: true })
      for (const [name, path] of pages) {
        await go(path)
        const { result } = await send('Runtime.evaluate', { returnByValue: true, expression:
          `(() => { const m = document.querySelector('main');
            // Clipped content: a box that hides overflow while its content is wider or taller,
            // unless it is meant to (ellipsis, line clamp, a scroll area, sr-only, icons).
            const clipped = [...document.querySelectorAll('main *')].filter(el => {
              const cs = getComputedStyle(el); const r = el.getBoundingClientRect()
              if (r.width === 0 || r.height === 0 || el.closest('.sr-only, svg, canvas, video')) return false
              if (cs.textOverflow === 'ellipsis' || cs.webkitLineClamp !== 'none') return false
              const hideX = cs.overflowX === 'hidden' || cs.overflowX === 'clip', hideY = cs.overflowY === 'hidden' || cs.overflowY === 'clip'
              return (hideX && el.scrollWidth > el.clientWidth + 2) || (hideY && el.scrollHeight > el.clientHeight + 2)
            }).slice(0, 8).map(el => el.tagName.toLowerCase() + '.' + String(el.className).split(' ').slice(0, 4).join('.') + ' "' + (el.textContent || '').trim().slice(0, 40) + '"')
            return { docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight, mainH: m ? m.scrollHeight : 0, lang: document.documentElement.lang, cls: document.documentElement.className, clipped } })()` })
        const v = result.value
        const shot = await send('Page.captureScreenshot', { format: 'png' })
        writeFileSync(join(dir, `${name}.png`), Buffer.from(shot.data, 'base64'))
        // Full content: the app scrolls inside <main>, so grow the viewport to the content height.
        const fullH = Math.min(Math.max(v.docH, v.mainH + 120, h), 6000)
        if (fullH > h + 40) {
          await send('Emulation.setDeviceMetricsOverride', { width: w, height: fullH, deviceScaleFactor: 1, mobile: false })
          await sleep(600)
          const full = await send('Page.captureScreenshot', { format: 'png' })
          writeFileSync(join(dir, `${name}-full.png`), Buffer.from(full.data, 'base64'))
          await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false })
        }
        report.push({ mode, size: `${w}x${h}`, page: name, horizontalScroll: v.docW > w, clipped: v.clipped, contentHeight: Math.max(v.docH, v.mainH), lang: v.lang, htmlClass: v.cls })
        process.stdout.write('.')
      }
    }
  }
} finally {
  ws.close()
  edge.kill()
  await sleep(800)
  try { rmSync(profile, { recursive: true, force: true }) } catch {}
}
writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 1))
console.log(`\n${report.length} captures; horizontal scroll on: ${report.filter(r => r.horizontalScroll).map(r => `${r.mode}/${r.size}/${r.page}`).join(', ') || 'none'}`)
console.log(`clipped content on: ${report.filter(r => r.clipped.length).map(r => `${r.mode}/${r.size}/${r.page} (${r.clipped.length})`).join(', ') || 'none'}`)
