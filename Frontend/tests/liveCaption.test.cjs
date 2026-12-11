const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

const resolveLocal = base => ['.tsx', '.ts', '/index.ts'].map(ext => base + ext).find(fs.existsSync) ?? base + '.tsx'
function load(file) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.ReactJSX,
  }}).outputText
  vm.runInNewContext(code, { exports, require: name => name.startsWith('.')
    ? load(resolveLocal(path.resolve(path.dirname(file), name))) : require(name) })
  return exports
}

const { pickCaption } = load(path.resolve('src/services/liveCaption.ts'))
const LiveCaption = load(path.resolve('src/components/live/LiveCaption.tsx')).default
const message = (source, text, extra = {}) => ({ id: text, sessionId: 's', source, text, timestamp: '2026-12-11T00:00:00Z', ...extra })

test('staff speaking wins over everything else', () => {
  const caption = pickCaption({ staffTranscript: ' where does it hurt ', signerGlosses: ['HEAD'], lastMessage: message('sign', 'HELLO') })
  assert.equal(caption.speaker, 'staff')
  assert.equal(caption.text, 'where does it hurt')
  assert.equal(caption.live, true)
})

test('the signer signing shows the sentence, or the signs until it forms', () => {
  const building = pickCaption({ signerGlosses: ['MY', 'HEAD_HURT'], signerSentence: null })
  assert.equal(building.speaker, 'signer')
  assert.equal(building.text, 'MY HEAD HURT')
  assert.match(building.route, /pause/)
  const formed = pickCaption({ signerGlosses: ['MY', 'HEAD_HURT'], signerSentence: 'My head hurts.' })
  assert.equal(formed.text, 'My head hurts.')
  assert.match(formed.route, /text and spoken/)
})

test('otherwise the last message decides who the caption belongs to', () => {
  assert.equal(pickCaption({ lastMessage: message('sign', 'YESTERDAY') }).speaker, 'signer')
  const typed = pickCaption({ lastMessage: message('speech', 'Since when?', { typed: true }), avatarSign: 'WHEN' })
  assert.deepEqual([typed.speaker, typed.channel], ['staff', 'typed'])
  assert.match(typed.route, /Avatar signing WHEN/)
  assert.equal(pickCaption({ lastMessage: message('phrase', 'Please take a seat') }).channel, 'phrase')
  assert.equal(pickCaption({ lastMessage: message('speech', 'Good afternoon') }).channel, 'spoken')
  assert.equal(pickCaption({}), null)
})

test('the caption names the speaker and shows a hint when nobody has talked yet', () => {
  const html = renderToStaticMarkup(React.createElement(LiveCaption, { caption: pickCaption({ lastMessage: message('sign', 'YESTERDAY') }) }))
  assert.match(html, /data-speaker="signer"/)
  assert.match(html, /Signer/)
  assert.match(html, /YESTERDAY/)
  assert.match(renderToStaticMarkup(React.createElement(LiveCaption, { caption: null })), /Captions appear here/)
})
