// Static accessibility check for user-facing pages (not the Lab or Collector).
// Flags controls without an accessible name and form fields without a label.
// Usage: node scripts/auditA11y.cjs   (exit code 1 when something is flagged)
const fs = require('fs')
const path = require('path')
const ts = require('typescript')

const root = path.join(__dirname, '..', 'src')
const skip = /(collector|lab|Collector|Lab|Boundary|Dataset)/

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return skip.test(entry.name) ? [] : files(full)
    return entry.name.endsWith('.tsx') && !skip.test(entry.name) ? [full] : []
  })
}

const NAME_ATTRS = ['aria-label', 'aria-labelledby', 'title']
const FIELDS = new Set(['input', 'select', 'textarea'])
const CONTROLS = new Set(['button', 'Button', 'a', 'NavLink', 'Link'])

function attrs(opening) {
  const out = {}
  for (const prop of opening.attributes.properties) {
    if (ts.isJsxAttribute(prop)) out[prop.name.getText()] = prop.initializer ? prop.initializer.getText() : 'true'
    else out['...spread'] = 'true'
  }
  return out
}

// True when a child carries readable text (literal text or any expression that is not an icon element).
function hasText(children) {
  return children.some(child => {
    if (ts.isJsxText(child)) return child.text.trim().length > 0
    if (ts.isJsxExpression(child)) return !!child.expression && expressionHasText(child.expression)
    if (ts.isJsxElement(child)) {
      const tag = child.openingElement.tagName.getText()
      if (/^[A-Z]/.test(tag) && !CONTROLS.has(tag) && tag !== 'Trans') return hasText(child.children)
      const a = attrs(child.openingElement)
      if (a['aria-hidden']) return false
      return hasText(child.children)
    }
    return false
  })
}

// `{open ? <X /> : <Y />}` or `{busy && <Spinner />}` is only text if a branch is.
function expressionHasText(expr) {
  if (ts.isParenthesizedExpression(expr)) return expressionHasText(expr.expression)
  if (ts.isJsxElement(expr) || ts.isJsxSelfClosingElement(expr) || ts.isJsxFragment(expr)) {
    return ts.isJsxSelfClosingElement(expr) ? false : hasText([...expr.children])
  }
  if (ts.isConditionalExpression(expr)) return expressionHasText(expr.whenTrue) || expressionHasText(expr.whenFalse)
  if (ts.isBinaryExpression(expr) && expr.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return expressionHasText(expr.right)
  return true
}

function insideLabel(node) {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isJsxElement(p) && p.openingElement.tagName.getText() === 'label') return true
  }
  return false
}

const findings = []
for (const file of files(root)) {
  const text = fs.readFileSync(file, 'utf8')
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const labelled = new Set([...text.matchAll(/htmlFor=["{]'?"?([\w-]+)/g)].map(m => m[1]))
  const visit = node => {
    const opening = ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : null
    if (opening) {
      const tag = opening.tagName.getText()
      const a = attrs(opening)
      const named = NAME_ATTRS.some(n => n in a) || '...spread' in a
      const where = `${path.relative(path.join(__dirname, '..'), file)}:${source.getLineAndCharacterOfPosition(opening.getStart()).line + 1}`
      if (CONTROLS.has(tag) && !named) {
        const children = ts.isJsxElement(node) ? node.children : []
        if (!hasText(children)) findings.push(`${where}  <${tag}> has no accessible name`)
      }
      if (FIELDS.has(tag) && !named && a.type !== '"hidden"' && a.type !== '"file"' && !insideLabel(node)) {
        const id = (a.id || '').replace(/["{}']/g, '')
        if (!id || !labelled.has(id)) findings.push(`${where}  <${tag}> has no label`)
      }
      if (tag === 'img' && !('alt' in a)) findings.push(`${where}  <img> has no alt`)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
}

console.log(findings.length ? findings.join('\n') : 'No unlabeled controls found.')
process.exitCode = findings.length ? 1 : 0
