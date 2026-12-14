import { ReactNode, useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowBigUp, ArrowBigUpDash, CornerDownLeft, Delete, KeyboardOff } from 'lucide-react'
import {
  CAPS_LOCK_MS, LETTER_ROWS, LONG_PRESS_MS, NUMBER_ROWS, REPEAT_DELAY_MS, REPEAT_INTERVAL_MS, SYMBOL_ROWS,
  accentsFor, autoCapitalizes, deleteBackward, insertText, keyboardKindFor, numberPadInsert, startsSentence,
  type KeyboardKind, type TouchKeyboardMode,
} from '../../services/touchKeyboard'
import { useLocation } from 'react-router-dom'
import { t } from '../../i18n'

type Field = HTMLInputElement | HTMLTextAreaElement
type Shift = 'off' | 'once' | 'lock'

interface TouchKeyboardProps {
  mode: TouchKeyboardMode
  // Pages that keep their own input (Live) turn the keyboard off here.
  disabled?: boolean
  // Height the keyboard covers at the bottom of the screen, 0 when closed,
  // so the page can leave room for it and keep the field in view.
  onInsetChange?: (px: number) => void
}

// Writes a value the way typing does: through the native setter, then an
// input event, so React's onChange and any other listener see a real edit.
function writeValue(field: Field, value: string) {
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(field, value)
  field.dispatchEvent(new Event('input', { bubbles: true }))
}

function selectionOf(field: Field): [number, number] {
  try {
    const end = field.value.length
    return [field.selectionStart ?? end, field.selectionEnd ?? end]
  } catch {
    return [field.value.length, field.value.length]
  }
}

function placeCaret(field: Field, caret: number) {
  try { field.setSelectionRange(caret, caret) } catch { /* email and number fields have no caret API */ }
}

// The phone-style keyboard for touch-only PCs. Mounted once in App; it opens
// for whichever text or number field has focus and types into it.
export default function TouchKeyboard({ mode, disabled = false, onInsetChange }: TouchKeyboardProps) {
  const [field, setField] = useState<Field | null>(null)
  const [kind, setKind] = useState<KeyboardKind>('text')
  const [symbols, setSymbols] = useState(false)
  const [shift, setShiftState] = useState<Shift>('off')
  const [accents, setAccents] = useState<{ options: string[], left: number, bottom: number, index: number } | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const fieldRef = useRef<Field | null>(null)
  const shiftRef = useRef<Shift>('off')
  const lastShiftTap = useRef(0)
  const lastPointer = useRef<string>('mouse')
  const savedInputMode = useRef<string | null>(null)
  // Number fields reject partial values like "1." when set, so the typed
  // text is kept here and written whole on every key.
  const numberBuffer = useRef({ text: '', written: '' })
  const active = !disabled && mode !== 'off'

  const setShift = useCallback((next: Shift) => { shiftRef.current = next; setShiftState(next) }, [])

  const autoShift = useCallback((target: Field) => {
    if (shiftRef.current === 'lock') return
    const [caret] = selectionOf(target)
    setShift(autoCapitalizes(target) && startsSentence(target.value, caret) ? 'once' : 'off')
  }, [setShift])

  const release = useCallback((target: Field | null) => {
    if (!target) return
    if (savedInputMode.current === null) target.removeAttribute('inputmode')
    else target.setAttribute('inputmode', savedInputMode.current)
    savedInputMode.current = null
  }, [])

  const close = useCallback(() => {
    release(fieldRef.current)
    fieldRef.current = null
    setField(null)
    setAccents(null)
  }, [release])

  const open = useCallback((target: Field, nextKind: KeyboardKind) => {
    if (fieldRef.current === target) return
    release(fieldRef.current)
    // inputmode="none" keeps the Windows touch keyboard from opening as well.
    savedInputMode.current = target.getAttribute('inputmode')
    target.setAttribute('inputmode', 'none')
    fieldRef.current = target
    numberBuffer.current = { text: target.value, written: target.value }
    setField(target)
    setKind(nextKind)
    setSymbols(false)
    shiftRef.current = 'off'
    autoShift(target)
  }, [autoShift, release])

  // Follow focus: open on a text or number field, close when focus leaves.
  useEffect(() => {
    if (!active) { close(); return }
    const wanted = () => mode === 'always' || lastPointer.current === 'touch' || lastPointer.current === 'pen'
    const onPointerDown = (event: PointerEvent) => {
      lastPointer.current = event.pointerType
      // A finger on a field that already had focus (from a mouse or Tab) opens it too.
      const target = event.target as Field
      if (event.pointerType !== 'mouse' && target === document.activeElement && !fieldRef.current) {
        const nextKind = keyboardKindFor(target)
        if (nextKind) open(target, nextKind)
      }
    }
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as Field
      if (panel.current?.contains(target)) return
      const nextKind = keyboardKindFor(target)
      if (nextKind && wanted()) open(target, nextKind)
      else if (fieldRef.current && target !== fieldRef.current) close()
    }
    const onFocusOut = (event: FocusEvent) => {
      const previous = fieldRef.current
      if (!previous || event.target !== previous) return
      // A key took focus (some browsers focus a tapped button): give it back.
      if (event.relatedTarget instanceof Node && panel.current?.contains(event.relatedTarget)) {
        previous.focus({ preventScroll: true })
        return
      }
      setTimeout(() => {
        if (fieldRef.current === previous && document.activeElement !== previous && !panel.current?.contains(document.activeElement)) close()
      }, 0)
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('focusout', onFocusOut)
    // A field already focused when the keyboard turns on.
    const current = document.activeElement as Field | null
    if (mode === 'always' && current && !fieldRef.current) {
      const nextKind = keyboardKindFor(current)
      if (nextKind) open(current, nextKind)
    }
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('focusout', onFocusOut)
    }
  }, [active, mode, open, close])

  useEffect(() => () => release(fieldRef.current), [release])

  // A new page removes the field without a focusout event.
  const pathname = useLocation().pathname
  useEffect(() => { close() }, [pathname, close])

  // Closed: out of the tab order and hidden from screen readers.
  const isOpen = field !== null
  useEffect(() => { if (panel.current) panel.current.inert = !isOpen }, [isOpen])

  // The field went away while the keyboard was open (a form was sent and removed).
  function current(): Field | null {
    const target = fieldRef.current
    if (target && !target.isConnected) { close(); return null }
    return target
  }

  // Report the covered height; once the page has made room, bring the field into view.
  useEffect(() => {
    if (!field || !panel.current) { onInsetChange?.(0); return }
    const node = panel.current
    const report = () => onInsetChange?.(node.offsetHeight)
    report()
    const observer = new ResizeObserver(report)
    observer.observe(node)
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => field.scrollIntoView({ block: 'nearest' })))
    return () => { observer.disconnect(); cancelAnimationFrame(frame) }
  }, [field, onInsetChange])

  function edit(apply: (value: string, start: number, end: number) => { value: string, caret: number }) {
    const target = current()
    if (!target) return
    const [start, end] = selectionOf(target)
    const next = apply(target.value, start, end)
    if (next.value === target.value) return
    if (target.maxLength >= 0 && next.value.length > target.maxLength && next.value.length > target.value.length) return
    writeValue(target, next.value)
    placeCaret(target, next.caret)
    autoShift(target)
  }

  function numberKey(key: string | 'backspace') {
    const target = current()
    if (!target) return
    const buffer = numberBuffer.current
    // The page changed the value itself (a reset, a step button): start from it.
    if (target.value !== buffer.written) buffer.text = target.value
    const text = key === 'backspace' ? buffer.text.slice(0, -1) : numberPadInsert(buffer.text, key)
    if (text === buffer.text) return
    buffer.text = text
    writeValue(target, text)
    buffer.written = target.value
  }

  function type(text: string) {
    if (kind === 'number') { numberKey(text); return }
    edit((value, start, end) => insertText(value, start, end, text))
  }

  function backspace() {
    if (kind === 'number') { numberKey('backspace'); return }
    edit(deleteBackward)
  }

  function enter() {
    const target = current()
    if (!target) return
    if (target instanceof HTMLTextAreaElement) { type('\n'); return }
    // Pages listen for Enter (send, add, next); a form without its own
    // handler is submitted, as a hardware Enter would.
    const down = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true })
    const handled = !target.dispatchEvent(down)
    target.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true }))
    if (!handled && target.form) target.form.requestSubmit()
  }

  function tapShift() {
    const now = performance.now()
    const quick = now - lastShiftTap.current < CAPS_LOCK_MS
    lastShiftTap.current = now
    if (shiftRef.current === 'off') setShift('once')
    else if (shiftRef.current === 'once') setShift(quick ? 'lock' : 'off')
    else setShift('off')
  }

  function hide() {
    fieldRef.current?.blur()
    close()
  }

  const upper = shift !== 'off'
  const letterRows = LETTER_ROWS.map(row => row.map(c => (upper ? c.toUpperCase() : c)))

  return (
    <div
      ref={panel}
      role="group"
      aria-label={t("On-screen keyboard")}
      aria-hidden={!isOpen || undefined}
      data-touch-keyboard-panel=""
      onMouseDown={event => event.preventDefault()}
      onContextMenu={event => event.preventDefault()}
      className={`fixed inset-x-0 bottom-0 z-50 select-none border-t border-border-strong bg-sky [touch-action:manipulation] [-webkit-touch-callout:none] transition-[transform,visibility] motion-reduce:transition-none ${isOpen
        ? 'visible translate-y-0 duration-[240ms] ease-[cubic-bezier(0.32,0.72,0,1)]'
        : 'invisible translate-y-full duration-[180ms] ease-[cubic-bezier(0.23,1,0.32,1)]'}`}
    >
      {kind === 'number' ? (
        <div className="mx-auto grid max-w-sm gap-2 p-2 pb-3">
          {NUMBER_ROWS.map(row => (
            <div key={row.join('')} className="flex gap-2">
              {row.map(k => <Key key={k} label={k} onTap={() => type(k)} />)}
            </div>
          ))}
          <div className="flex gap-2">
            <Key label="." ariaLabel={t("Decimal point")} onTap={() => type('.')} />
            <Key label="0" onTap={() => type('0')} />
            <Key label={<Delete size={24} aria-hidden="true" />} ariaLabel={t("Delete")} tone="function" onDown={backspace} repeat />
          </div>
          <div className="flex gap-2">
            <Key label={<KeyboardOff size={22} aria-hidden="true" />} ariaLabel={t("Hide keyboard")} tone="function" onTap={hide} />
            <Key label="−" ariaLabel={t("Minus")} tone="function" onTap={() => type('-')} />
            <Key label={<CornerDownLeft size={24} aria-hidden="true" />} ariaLabel={t("Enter")} tone="primary" onTap={enter} />
          </div>
        </div>
      ) : (
        <div className="mx-auto grid max-w-[64rem] gap-2 p-2 pb-3">
          {symbols ? (
            <>
              <Row>{SYMBOL_ROWS[0].map(k => <Key key={k} label={k} onTap={() => type(k)} />)}</Row>
              <Row inset>{SYMBOL_ROWS[1].map(k => <Key key={k} label={k} onTap={() => type(k)} />)}</Row>
              <Row>
                {SYMBOL_ROWS[2].map(k => <Key key={k} label={k} onTap={() => type(k)} />)}
                <Key label={<Delete size={24} aria-hidden="true" />} ariaLabel={t("Delete")} tone="function" onDown={backspace} repeat />
              </Row>
            </>
          ) : (
            <>
              <Row>{letterRows[0].map(k => <LetterKey key={k} letter={k} upper={upper} onType={type} onAccents={setAccents} />)}</Row>
              <Row inset>{letterRows[1].map(k => <LetterKey key={k} letter={k} upper={upper} onType={type} onAccents={setAccents} />)}</Row>
              <Row>
                <Key
                  label={shift === 'lock' ? <ArrowBigUpDash size={24} aria-hidden="true" /> : <ArrowBigUp size={24} aria-hidden="true" fill={shift === 'once' ? 'currentColor' : 'none'} />}
                  ariaLabel={shift === 'lock' ? t("Caps lock on") : t("Shift")}
                  pressed={shift !== 'off'}
                  tone="function" grow={1.5} onTap={tapShift}
                />
                {letterRows[2].map(k => <LetterKey key={k} letter={k} upper={upper} onType={type} onAccents={setAccents} />)}
                <Key label={<Delete size={24} aria-hidden="true" />} ariaLabel={t("Delete")} tone="function" grow={1.5} onDown={backspace} repeat />
              </Row>
            </>
          )}
          <Row>
            <Key label={symbols ? 'ABC' : '?123'} ariaLabel={symbols ? t("Letters") : t("Numbers and symbols")} tone="function" grow={1.5} small onTap={() => setSymbols(s => !s)} />
            <Key label="," onTap={() => type(',')} />
            <Key label={<span className="text-sm font-medium text-text-2">{t("space")}</span>} ariaLabel={t("Space")} grow={5} onTap={() => type(' ')} />
            <Key label="." onTap={() => type('.')} />
            <Key label={<CornerDownLeft size={24} aria-hidden="true" />} ariaLabel={t("Enter")} tone="primary" grow={1.5} onTap={enter} />
            <Key label={<KeyboardOff size={22} aria-hidden="true" />} ariaLabel={t("Hide keyboard")} tone="function" onTap={hide} />
          </Row>
        </div>
      )}
      {accents && (
        <div
          aria-hidden="true"
          className="fixed z-[51] flex gap-1 rounded-xl border border-border bg-surface p-1 shadow-lg"
          style={{ left: accents.left, bottom: accents.bottom }}
        >
          {accents.options.map((c, i) => (
            <span key={c} data-accent-index={i}
              className={`flex h-14 w-12 items-center justify-center rounded-lg text-2xl font-medium ${i === accents.index ? 'bg-signal text-white' : 'text-ink'}`}>
              {c}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function Row({ children, inset = false }: { children: ReactNode, inset?: boolean }) {
  // inset: the middle letter row sits half a key in from each side, as on a phone.
  return <div className={`flex gap-1.5 ${inset ? 'px-[4.5%]' : ''}`}>{children}</div>
}

interface KeyProps {
  label: ReactNode
  ariaLabel?: string
  tone?: 'char' | 'function' | 'primary'
  grow?: number
  small?: boolean
  pressed?: boolean
  // onTap runs when the finger lifts (as on a phone); onDown runs at once.
  onTap?: () => void
  onDown?: () => void
  repeat?: boolean
}

const tones = {
  char: 'bg-surface border-border text-ink data-[down]:bg-signal-light data-[down]:border-signal',
  function: 'bg-surface-tint border-border text-ink data-[down]:bg-signal-light data-[down]:border-signal data-[on]:bg-signal-light data-[on]:border-signal data-[on]:text-signal-ink',
  primary: 'bg-signal border-signal text-white data-[down]:bg-signal-hover',
}

const keyBase = 'flex h-14 min-w-0 items-center justify-center rounded-lg border font-medium leading-none '
  + 'transition-[background-color,border-color,transform] duration-100 ease-out data-[down]:scale-[0.96] data-[down]:duration-0 motion-reduce:transition-none motion-reduce:data-[down]:scale-100'

function Key({ label, ariaLabel, tone = 'char', grow = 1, small = false, pressed, onTap, onDown, repeat = false }: KeyProps) {
  const [down, setDown] = useState(false)
  const timers = useRef<{ delay?: number, interval?: number }>({})
  const stop = () => {
    window.clearTimeout(timers.current.delay)
    window.clearInterval(timers.current.interval)
    timers.current = {}
    setDown(false)
  }
  useEffect(() => stop, [])
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={ariaLabel}
      aria-pressed={pressed}
      data-down={down || undefined}
      data-on={pressed || undefined}
      style={{ flexGrow: grow, flexBasis: 0 }}
      className={`${keyBase} ${tones[tone]} ${small ? 'text-base font-semibold' : 'text-2xl'}`}
      onPointerDown={(event: ReactPointerEvent<HTMLButtonElement>) => {
        event.preventDefault()
        event.currentTarget.setPointerCapture?.(event.pointerId)
        setDown(true)
        if (onDown) {
          onDown()
          if (repeat) timers.current.delay = window.setTimeout(() => { timers.current.interval = window.setInterval(onDown, REPEAT_INTERVAL_MS) }, REPEAT_DELAY_MS)
        }
      }}
      onPointerUp={() => { if (down) onTap?.(); stop() }}
      onPointerCancel={stop}
    >
      {label}
    </button>
  )
}

interface LetterKeyProps {
  letter: string
  upper: boolean
  onType: (text: string) => void
  onAccents: (state: { options: string[], left: number, bottom: number, index: number } | null) => void
}

// A letter: types on release; held, shows its accents (ñ, é …) to slide onto.
function LetterKey({ letter, upper, onType, onAccents }: LetterKeyProps) {
  const [down, setDown] = useState(false)
  const timer = useRef<number>()
  const popup = useRef<{ options: string[], index: number, left: number, bottom: number } | null>(null)
  const options = accentsFor(letter, upper)
  const finish = () => {
    window.clearTimeout(timer.current)
    popup.current = null
    onAccents(null)
    setDown(false)
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return (
    <button
      type="button"
      tabIndex={-1}
      data-down={down || undefined}
      style={{ flexGrow: 1, flexBasis: 0 }}
      className={`${keyBase} ${tones.char} text-2xl`}
      onPointerDown={event => {
        event.preventDefault()
        event.currentTarget.setPointerCapture?.(event.pointerId)
        setDown(true)
        if (!options.length) return
        const rect = event.currentTarget.getBoundingClientRect()
        timer.current = window.setTimeout(() => {
          const place = { left: Math.max(8, rect.left - 4), bottom: window.innerHeight - rect.top + 6 }
          popup.current = { options, index: 0, ...place }
          onAccents({ options, index: 0, ...place })
        }, LONG_PRESS_MS)
      }}
      onPointerMove={event => {
        const current = popup.current
        if (!current) return
        const hit = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-accent-index]')
        const index = hit ? Number(hit.getAttribute('data-accent-index')) : current.index
        if (index !== current.index) {
          current.index = index
          onAccents({ options: current.options, left: current.left, bottom: current.bottom, index })
        }
      }}
      onPointerUp={() => {
        if (!down) return
        const current = popup.current
        onType(current ? current.options[current.index] : letter)
        finish()
      }}
      onPointerCancel={finish}
    >
      {letter}
    </button>
  )
}
