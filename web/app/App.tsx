import type { ComponentChildren } from 'preact'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { Address } from 'viem'
import type { LiveCircuit } from '../../src/core/chain.ts'
import type { GasReport } from '../../src/core/gas.ts'
import { generate } from '../../src/core/generate.ts'
import { generateJs } from '../../src/core/generate-js.ts'
import { evaluate, type FlatCircuit, type Hex } from '../../src/core/netlist.ts'
import { defaultProfile, parseProfile, validateProfile, type Pin, type PinProfile } from '../../src/core/profile.ts'
import { bindDecodedPins, buildShareUrl, decodePinParam } from '../../src/core/share.ts'
import { copyText } from '../copy.ts'
import { highlight, type Lang } from '../highlight.ts'
import { circuitKey, exampleFor, EXAMPLES } from './examples.ts'
import { APP_TEXT, exampleTitle, formatTryError, translateError, translateStage, useLang } from './i18n.ts'
import { needsCompiler } from './measure.ts'
import {
  compareOnChainOutput,
  decodePins,
  defaultTryInputs,
  rangeHint,
  reconcileTryInputs,
  runOnce,
  type DecodedPin,
  type PinErrorMap,
  type PinInputValues,
} from './tryit.ts'

export interface AppProps {
  load: (processor: string, circuitId: string) => Promise<LiveCircuit>
  measure: (c: FlatCircuit, p: PinProfile, onStage: (s: string) => void) => Promise<GasReport>
  verify?: (processor: Address, circuitId: bigint, inputsHex: Hex) => Promise<Hex>
  initial?: { processor: string; circuitId: string; encodedPins?: string }
}

type Group = 'inputs' | 'outputs'
const n = (x: number) => x.toLocaleString('en')
const message = (e: unknown) => (e as { shortMessage?: string }).shortMessage ?? (e as Error).message ?? String(e)
const range = (p: Pin) => (p.bitWidth === 1 ? `${p.bitOffset}` : `${p.bitOffset}–${p.bitOffset + p.bitWidth - 1}`)
const storeKey = (key: string) => `pinout:${key}`

function remembered(key: string): PinProfile | null {
  try {
    const saved = localStorage.getItem(storeKey(key))
    return saved ? parseProfile(saved) : null
  } catch {
    return null
  }
}

/** Moves a pin to another place in the list. Bit ranges follow the new order; unnamed gaps stay where they were. */
export function movePin(pins: Pin[], from: number, to: number): Pin[] {
  if (to < 0 || to >= pins.length || from === to) return pins
  const gaps = pins.map((p, i) => p.bitOffset - (i ? pins[i - 1]!.bitOffset + pins[i - 1]!.bitWidth : 0))
  const next = pins.slice()
  next.splice(to, 0, ...next.splice(from, 1))
  let at = 0
  return next.map((p, i) => {
    const bitOffset = at + gaps[i]!
    at = bitOffset + p.bitWidth
    return { ...p, bitOffset }
  })
}

/** First run of bits that has no name yet. */
function firstGap(pins: Pin[], bits: number): [number, number] | null {
  const used = new Set(pins.flatMap((p) => Array.from({ length: p.bitWidth || 0 }, (_, i) => p.bitOffset + i)))
  for (let start = 0; start < bits; start++) {
    if (used.has(start)) continue
    let end = start
    while (end + 1 < bits && !used.has(end + 1)) end++
    return [start, end]
  }
  return null
}

export function App({ load, measure, verify, initial }: AppProps) {
  const lang = useLang()
  const t = APP_TEXT[lang]
  const [form, setForm] = useState(initial ?? { processor: '', circuitId: '' })
  const [busy, setBusy] = useState(!!initial)
  const [error, setError] = useState('')
  const [live, setLive] = useState<LiveCircuit | null>(null)
  const [loadedProc, setLoadedProc] = useState('')
  const [profile, setProfile] = useState<PinProfile | null>(null)
  const [linkNote, setLinkNote] = useState(false)
  const [measured, setMeasured] = useState(false)
  const turn = useRef(0)

  async function open(processor: string, circuitId: string, imported?: PinProfile, encodedPins?: string) {
    const mine = ++turn.current
    setForm({ processor, circuitId })
    setBusy(true)
    setError('')
    setLinkNote(false)
    try {
      const c = await load(processor, circuitId)
      if (mine !== turn.current) return
      const key = circuitKey(c)
      const where = { chainId: 196, processor: c.processor, circuitId: String(c.circuitId) }
      let shared: PinProfile | undefined
      if (encodedPins) {
        try {
          const bound = bindDecodedPins(decodePinParam(encodedPins), where, c.flat)
          if (bound.ok) shared = bound.profile
          else setLinkNote(true)
        } catch {
          setLinkNote(true)
        }
      }
      const candidates = [imported, shared, remembered(key), exampleFor(key)?.profile]
      const next = candidates.find((p) => p && (p === imported || p === shared || !validateProfile(p, c.flat).length))
      if (!live || circuitKey(live) !== key) setMeasured(false)
      setLive(c)
      setLoadedProc(processor.trim() || c.processor)
      setProfile(next ? { ...next, circuit: where } : defaultProfile(`Circuit${c.circuitId}`, where, c.flat))
      const params = new URLSearchParams(location.search)
      params.set('p', processor)
      params.set('c', circuitId)
      params.delete('n')
      history.replaceState(null, '', `?${params.toString()}`)
    } catch (e) {
      if (mine !== turn.current) return
      setLive(null)
      setError(message(e))
    }
    setBusy(false)
  }

  useEffect(() => {
    // Let the page paint before asking X Layer.
    if (initial) requestAnimationFrame(() => setTimeout(() => open(initial.processor, initial.circuitId, undefined, initial.encodedPins)))
  }, [])

  useEffect(() => {
    if (!profile || !live) return
    try {
      localStorage.setItem(storeKey(circuitKey(profile.circuit)), JSON.stringify(profile))
    } catch {
      /* storage can be full or blocked; naming still works */
    }
  }, [profile])

  async function importFile(input: HTMLInputElement) {
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    try {
      const p = parseProfile(await file.text())
      await open(p.circuit.processor, p.circuit.circuitId, p)
    } catch (e) {
      setError(message(e))
    }
  }

  const ready = !!live && !!profile && !validateProfile(profile, live.flat).length
  return (
    <>
      <Steps done={[!!live, ready, ready, measured]} />
      <Panel id="load" step={1} title={t.loadTitle}>
        <form
          class="load"
          onSubmit={(e) => {
            e.preventDefault()
            open(form.processor, form.circuitId)
          }}
        >
          <label class="field grow">
            {t.processorLabel}
            <input required autocomplete="off" spellcheck={false} placeholder="39" value={form.processor} onInput={(e) => setForm({ ...form, processor: e.currentTarget.value })} />
          </label>
          <label class="field">
            {t.circuitIdLabel}
            <input required autocomplete="off" inputMode="numeric" placeholder="13" value={form.circuitId} onInput={(e) => setForm({ ...form, circuitId: e.currentTarget.value })} />
          </label>
          <button class="btn" disabled={busy}>{busy ? t.readingBtn : t.loadBtn}</button>
          <label class="btn outline import">
            {t.importBtn}
            <input type="file" accept="application/json,.json" onChange={(e) => importFile(e.currentTarget)} />
          </label>
        </form>
        {error && (
          <>
            <p class="error" role="alert">{translateError(error, lang)}</p>
            <p>{t.loadErrorHint}</p>
          </>
        )}
        <div class="examples" role="group" aria-labelledby="ex">
          <span id="ex">{t.examplesLabel}</span>
          {EXAMPLES.map((x) => (
            <button type="button" aria-pressed={!!live && circuitKey(live) === circuitKey(x.profile.circuit)} disabled={busy} onClick={() => open(x.processor, x.circuitId)}>
              {exampleTitle(x.title, lang)}
            </button>
          ))}
        </div>
      </Panel>
      {busy && !live && <div class="panel reading" role="status">{t.readingStatus}</div>}
      {live && profile && (
        <div class={busy ? 'stale' : ''}>
          {linkNote && <p class="share-note" role="status">{t.shareIgnoredNote}</p>}
          <Workbench key={circuitKey(live)} live={live} processorParam={loadedProc} profile={profile} setProfile={setProfile} measure={measure} verify={verify} onMeasured={setMeasured} />
        </div>
      )}
    </>
  )
}

function Steps({ done }: { done: boolean[] }) {
  const lang = useLang()
  const t = APP_TEXT[lang]
  const current = done.indexOf(false)
  return (
    <ol class="steps" aria-label={t.progressAria}>
      {t.steps.map((label, i) => {
        const reachable = i === 0 || done[0]
        const inner = <><i aria-hidden="true">{done[i] ? '✓' : i + 1}</i>{label}{done[i] && <span class="sr">{t.stepDoneSr}</span>}</>
        return (
          <li class={done[i] ? 'done' : ''} aria-current={i === current ? 'step' : undefined}>
            {reachable ? <a href={['#load', '#pins', '#files', '#gas'][i]}>{inner}</a> : <span>{inner}</span>}
          </li>
        )
      })}
    </ol>
  )
}

function Panel({ id, step, title, side, children }: { id: string; step?: number; title: string; side?: string; children: ComponentChildren }) {
  return (
    <section class="panel" id={id} aria-label={title}>
      <h2>{step !== undefined && <i aria-hidden="true">{step}</i>}{title}{side && <small>{side}</small>}</h2>
      {children}
    </section>
  )
}

interface BenchProps {
  live: LiveCircuit
  processorParam: string
  profile: PinProfile
  setProfile: (p: PinProfile) => void
  measure: AppProps['measure']
  verify?: AppProps['verify']
  onMeasured: (done: boolean) => void
}

function Workbench({ live, processorParam, profile, setProfile, measure, verify, onMeasured }: BenchProps) {
  const lang = useLang()
  const t = APP_TEXT[lang]
  const c = live.flat
  const [bits, setBits] = useState(0n)
  const [state, setState] = useState(0n)
  const [drag, setDrag] = useState<{ g: Group; i: number } | null>(null)
  const issues = validateProfile(profile, c)
  const result = evaluate(c, bits, state)
  const { output, jsOutput, failure } = useMemo(() => {
    if (issues.length) return { output: null, jsOutput: null, failure: '' }
    try {
      return { output: generate(c, profile), jsOutput: generateJs(c, profile), failure: '' }
    } catch (e) {
      return { output: null, jsOutput: null, failure: message(e) }
    }
  }, [profile])

  const shareHref = useMemo(
    () =>
      buildShareUrl({
        processor: processorParam || live.processor,
        circuitId: live.circuitId,
        profile: issues.length === 0 ? profile : null,
        lang: lang === 'zh' ? 'zh' : undefined,
      }),
    [processorParam, live.processor, live.circuitId, profile, issues.length, lang],
  )
  const shareFullUrl = typeof location !== 'undefined' && location.origin && location.origin !== 'null' ? `${location.origin}${shareHref}` : shareHref

  const setPins = (g: Group, pins: Pin[]) => setProfile({ ...profile, [g]: pins })
  const value = (v: bigint, p: Pin) => (v >> BigInt(p.bitOffset || 0)) & ((1n << BigInt(p.bitWidth || 1)) - 1n)
  const poke = (p: Pin, v: bigint) => {
    const mask = ((1n << BigInt(p.bitWidth)) - 1n) << BigInt(p.bitOffset)
    setBits((bits & ~mask) | ((v << BigInt(p.bitOffset)) & mask))
  }

  const bank = (g: Group, count: number) => {
    const pins = profile[g]
    const gap = firstGap(pins, count)
    const heading = g === 'inputs' ? t.inputsHeading : t.outputsHeading
    const side = g === 'inputs' ? t.inputSide : t.outputSide
    const edit = (i: number, patch: Partial<Pin>) => {
      const shift = patch.bitWidth ? patch.bitWidth - pins[i]!.bitWidth : 0
      setPins(g, pins.map((p, k) => (k === i ? { ...p, ...patch } : k > i && shift ? { ...p, bitOffset: p.bitOffset + shift } : p)))
    }
    const move = (from: number, to: number) => {
      const next = movePin(pins, from, to)
      if (next !== pins) setPins(g, next)
      return next !== pins
    }
    const rowUnder = (e: PointerEvent) => {
      const row = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(`.${g} [data-pin]`)
      return row ? Number(row.dataset.pin) : -1
    }
    return (
      <section class={`bank ${g}`} aria-label={heading}>
        <h3>{heading}</h3>
        {pins.length > 0 && (
          <div class="pin heads" aria-hidden="true">
            <span />
            <span>{t.bitsHead}</span>
            <span>{t.nameHead}</span>
            <span>{t.typeHead}</span>
            <span>{t.widthHead}</span>
            <span>{g === 'inputs' ? t.tryHead : t.answerHead}</span>
          </div>
        )}
        {pins.map((p, i) => {
          const bad = issues.find((x) => x.where === g && x.index === i)
          const label = `${side} ${i + 1}`
          return (
            <div class={`pin${drag?.g === g && drag.i === i ? ' dragging' : ''}`} key={i} data-pin={i}>
              <button
                type="button" class="grip" disabled={pins.length < 2}
                aria-label={t.moveAria(p.name || label)}
                onKeyDown={(e) => {
                  const to = { ArrowUp: i - 1, ArrowDown: i + 1 }[e.key]
                  if (to === undefined) return
                  e.preventDefault()
                  const grips = e.currentTarget.closest('.bank')!.querySelectorAll<HTMLElement>('.grip')
                  if (move(i, to)) grips[to]!.focus()
                }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture?.(e.pointerId)
                  setDrag({ g, i })
                }}
                onPointerMove={(e) => {
                  const to = drag?.g === g ? rowUnder(e) : -1
                  if (to >= 0 && to !== drag!.i && move(drag!.i, to)) setDrag({ g, i: to })
                }}
                onPointerUp={() => setDrag(null)}
                onPointerCancel={() => setDrag(null)}
              >
                <svg viewBox="0 0 10 16" aria-hidden="true"><path d="M1 2h2v2H1zm6 0h2v2H7zM1 7h2v2H1zm6 0h2v2H7zM1 12h2v2H1zm6 0h2v2H7z" /></svg>
              </button>
              <span class="bits" aria-hidden="true">{range(p)}</span>
              <input aria-label={t.pinNameAria(label)} aria-invalid={!!bad} aria-describedby={bad ? `${g}-${i}-error` : undefined} spellcheck={false} autocomplete="off" value={p.name} onInput={(e) => edit(i, { name: e.currentTarget.value })} />
              <select
                aria-label={t.pinTypeAria(label)}
                value={p.type}
                onChange={(e) => edit(i, e.currentTarget.value === 'boolean' ? { type: 'boolean', bitWidth: 1 } : { type: 'uint' })}
              >
                <option value="boolean">bool</option>
                <option value="uint">uint</option>
              </select>
              <input
                aria-label={t.pinWidthAria(label)}
                type="number" min={1} max={count} value={p.bitWidth}
                onChange={(e) => {
                  const w = Math.max(1, Math.min(count, Math.trunc(e.currentTarget.valueAsNumber) || 1))
                  edit(i, { bitWidth: w, type: w > 1 ? 'uint' : p.type })
                }}
              />
              <span class="small-label" aria-hidden="true">{g === 'inputs' ? t.tryHead : t.answerHead}</span>
              {g === 'outputs' ? (
                <output aria-label={t.answerAria(p.name)}>{p.type === 'boolean' ? String(value(result.outputs, p) === 1n) : value(result.outputs, p).toString()}</output>
              ) : p.type === 'boolean' ? (
                <label class="check"><input type="checkbox" aria-label={t.tryAria(p.name)} checked={value(bits, p) === 1n} onChange={(e) => poke(p, e.currentTarget.checked ? 1n : 0n)} /></label>
              ) : (
                <input
                  aria-label={t.tryAria(p.name)} inputMode="numeric" autocomplete="off" value={value(bits, p).toString()}
                  onInput={(e) => {
                    const tVal = e.currentTarget.value.trim()
                    const v = /^\d{0,78}$/.test(tVal) ? BigInt(tVal || 0) : -1n
                    const ok = v >= 0n && v < 1n << BigInt(p.bitWidth)
                    if (ok) poke(p, v)
                    else e.currentTarget.value = value(bits, p).toString()
                  }}
                />
              )}
              <button type="button" class="remove" aria-label={t.removeAria(p.name || label)} onClick={() => setPins(g, pins.filter((_, k) => k !== i))}>×</button>
              {bad && <p class="pin-error" id={`${g}-${i}-error`}>{translateError(bad.message, lang)}</p>}
            </div>
          )
        })}
        {!count && <p>{t.noInputsNote}</p>}
        {gap && (
          <p class="gap">
            {gap[0] === gap[1] ? t.gapSingle(gap[0]) : t.gapRange(gap[0], gap[1])}{' '}
            <button
              type="button" class="link"
              onClick={() => {
                const taken = new Set(pins.map((p) => p.name))
                let k = pins.length
                while (taken.has(`pin${k}`)) k++
                const width = gap[1] - gap[0] + 1
                setPins(g, [...pins, { name: `pin${k}`, bitOffset: gap[0], bitWidth: width, type: width === 1 ? 'boolean' : 'uint' } as Pin].sort((a, b) => a.bitOffset - b.bitOffset))
              }}
            >
              {t.addPin}
            </button>
          </p>
        )}
      </section>
    )
  }

  const parts = [`${n(c.counts.nand)} NAND`, c.counts.latch && `${n(c.counts.latch)} LATCH`, c.counts.ref && `${n(c.counts.ref)} REF`].filter(Boolean).join(', ')
  return (
    <>
      <Panel id="pins" step={2} title={t.namePinsTitle} side={t.circuitSide(live.circuitId, parts)}>
        <div class="setup">
          <label class="field">
            {t.libraryName}
            <input spellcheck={false} autocomplete="off" value={profile.name} aria-invalid={issues.some((i) => i.where === 'name')} onInput={(e) => setProfile({ ...profile, name: e.currentTarget.value })} />
          </label>
          {c.nState > 0 && (
            <div class="memory">
              <p>{t.memoryLabel} {profile.state.length ? profile.state.map((p) => <><span>{p.name}</span><output>{value(state, p).toString()}</output></>) : <output>{state.toString()}</output>}</p>
              <button type="button" class="btn second small" onClick={() => setState(result.state)}>{t.nextBeat}</button>
              <button type="button" class="btn second small" onClick={() => setState(0n)}>{t.reset}</button>
            </div>
          )}
          <div class="share-bar">
            <button type="button" class="btn second small" key={`share-${lang}`} onClick={(e) => copyText(e.currentTarget, shareFullUrl)}>
              {t.shareCopyBtn}
            </button>
            <a class="btn outline small" href={shareHref}>{t.shareOpenLink}</a>
          </div>
        </div>
        <div class="banks">
          {bank('inputs', c.nIn)}
          {bank('outputs', c.nOut)}
        </div>
        {issues.filter((i) => i.index < 0).map((i) => <p class="error" role="alert">{translateError(i.message, lang)}</p>)}
      </Panel>
      <TryIt live={live} profile={profile} hasIssues={issues.length > 0} verify={verify} />
      <Panel id="files" step={3} title={t.generateTitle}>
        {failure && <p class="error" role="alert">{translateError(failure, lang)}</p>}
        {output && jsOutput ? (
          <Files
            files={[
              { tab: t.tabs[0], name: `${output.libraryName}.sol`, text: output.library, lang: 'sol', kind: 'sol' },
              { tab: t.tabs[1], name: `${jsOutput.moduleName}.ts`, text: jsOutput.typescript, lang: 'ts', kind: 'js' },
              { tab: t.tabs[2], name: `${jsOutput.moduleName}.js`, text: jsOutput.javascript, lang: 'js', kind: 'js' },
              { tab: t.tabs[3], name: `${output.libraryName}.t.sol`, text: output.test, lang: 'sol', kind: 'sol' },
              { tab: t.tabs[4], name: 'pins.json', text: output.profile, lang: 'json', kind: 'sol' },
              { tab: t.tabs[5], name: 'README.md', text: output.readme, lang: 'md', kind: 'sol' },
            ]}
            rights={!output.compiledUnavailable}
          />
        ) : (
          !failure && <p>{t.fixPinsCode}</p>
        )}
      </Panel>
      {output && <Gas c={c} profile={profile} measure={measure} note={output.compiledUnavailable} onMeasured={onMeasured} />}
    </>
  )
}

interface TryItProps {
  live: LiveCircuit
  profile: PinProfile
  hasIssues: boolean
  verify?: AppProps['verify']
}

interface TrySnapshot {
  inputHex: Hex
  outputHex: Hex
  outputWord: bigint
  nextStateHex: Hex
  outputs: DecodedPin[]
}

function TryIt({ live, profile, hasIssues, verify }: TryItProps) {
  const lang = useLang()
  const t = APP_TEXT[lang]
  const c = live.flat
  const stateful = c.nState > 0

  const [rawInputs, setRawInputs] = useState<PinInputValues>(() => defaultTryInputs(profile))
  const [errors, setErrors] = useState<PinErrorMap>({})
  const [tryState, setTryState] = useState(0n)
  const [beat, setBeat] = useState(0)
  const [snapshot, setSnapshot] = useState<TrySnapshot | null>(() => {
    if (stateful || hasIssues) return null
    const init = runOnce(c, profile, defaultTryInputs(profile), 0n)
    return init.ok
      ? { inputHex: init.inputHex, outputHex: init.outputHex, outputWord: init.outputWord, nextStateHex: init.nextStateHex, outputs: init.outputs }
      : null
  })
  const [showRaw, setShowRaw] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [verifyResult, setVerifyResult] = useState<{ matches: boolean; hex: Hex } | null>(null)
  const [verifyError, setVerifyError] = useState('')

  const pinSignature = useMemo(
    () =>
      JSON.stringify([
        profile.inputs.map((p) => [p.name, p.bitOffset, p.bitWidth, p.type]),
        profile.outputs.map((p) => [p.name, p.bitOffset, p.bitWidth, p.type]),
        profile.state.map((p) => [p.name, p.bitOffset, p.bitWidth, p.type]),
      ]),
    [profile],
  )

  useEffect(() => {
    const nextVals = reconcileTryInputs(profile.inputs, rawInputs)
    setRawInputs(nextVals)
    setVerifyResult(null)
    setVerifyError('')
    if (hasIssues) {
      setErrors({})
      return
    }
    if (!stateful) {
      const res = runOnce(c, profile, nextVals, 0n)
      if (res.ok) {
        setErrors({})
        setSnapshot({ inputHex: res.inputHex, outputHex: res.outputHex, outputWord: res.outputWord, nextStateHex: res.nextStateHex, outputs: res.outputs })
      } else {
        setErrors(res.errors)
        setSnapshot(null)
      }
    }
  }, [pinSignature, hasIssues])

  function updateInput(name: string, val: string | boolean) {
    const next = { ...rawInputs, [name]: val }
    setRawInputs(next)
    setVerifyResult(null)
    setVerifyError('')
    if (!stateful) {
      const res = runOnce(c, profile, next, 0n)
      if (res.ok) {
        setErrors({})
        setSnapshot({ inputHex: res.inputHex, outputHex: res.outputHex, outputWord: res.outputWord, nextStateHex: res.nextStateHex, outputs: res.outputs })
      } else {
        setErrors(res.errors)
        setSnapshot(null)
      }
    } else if (errors[name]) {
      const copy = { ...errors }
      delete copy[name]
      setErrors(copy)
    }
  }

  function handleRun() {
    setVerifyResult(null)
    setVerifyError('')
    const res = runOnce(c, profile, rawInputs, 0n)
    if (!res.ok) {
      setErrors(res.errors)
      setSnapshot(null)
      return
    }
    setErrors({})
    setSnapshot({ inputHex: res.inputHex, outputHex: res.outputHex, outputWord: res.outputWord, nextStateHex: res.nextStateHex, outputs: res.outputs })
  }

  function handleStep() {
    const res = runOnce(c, profile, rawInputs, tryState)
    if (!res.ok) {
      setErrors(res.errors)
      return
    }
    setErrors({})
    setTryState(res.nextStateWord)
    setBeat((b) => b + 1)
    setSnapshot({ inputHex: res.inputHex, outputHex: res.outputHex, outputWord: res.outputWord, nextStateHex: res.nextStateHex, outputs: res.outputs })
  }

  function handleReset() {
    setTryState(0n)
    setBeat(0)
    setSnapshot(null)
    setErrors({})
  }

  async function handleVerify() {
    if (!verify) return
    setVerifyResult(null)
    setVerifyError('')
    const res = runOnce(c, profile, rawInputs, 0n)
    if (!res.ok) {
      setErrors(res.errors)
      setSnapshot(null)
      return
    }
    setErrors({})
    setSnapshot({ inputHex: res.inputHex, outputHex: res.outputHex, outputWord: res.outputWord, nextStateHex: res.nextStateHex, outputs: res.outputs })
    setVerifying(true)
    try {
      const onChainHex = await verify(live.processor, live.circuitId, res.inputHex)
      const cmp = compareOnChainOutput(onChainHex, c.nOut, res.outputWord)
      setVerifyResult({ matches: cmp.matches, hex: onChainHex })
    } catch (e) {
      setVerifyError(message(e))
    }
    setVerifying(false)
  }

  const currentStatePins = useMemo(() => decodePins(profile.state, tryState), [profile.state, tryState])
  const side = stateful ? t.trySideStateful(c.nState) : t.trySideComb

  return (
    <Panel id="try" title={t.tryTitle} side={side}>
      {hasIssues ? (
        <p>{t.tryFixPins}</p>
      ) : (
        <div class="try-body">
          <form
            class="try-form"
            onSubmit={(e) => {
              e.preventDefault()
              if (stateful) handleStep()
              else handleRun()
            }}
          >
            {c.nIn === 0 ? (
              <p class="try-note">{t.tryNoInputs}</p>
            ) : profile.inputs.length === 0 ? (
              <p class="try-note">{t.tryNoNamedInputs}</p>
            ) : (
              <div class="try-inputs">
                {profile.inputs.map((pin) => {
                  const err = errors[pin.name]
                  const fieldId = `try-in-${pin.name}`
                  const errId = `try-err-${pin.name}`
                  if (pin.type === 'boolean') {
                    const checked = Boolean(rawInputs[pin.name])
                    return (
                      <div class="try-field try-field-bool" key={pin.name}>
                        <label class="try-bool" for={fieldId}>
                          <span class="check">
                            <input
                              id={fieldId}
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => updateInput(pin.name, e.currentTarget.checked)}
                            />
                          </span>
                          <span class="try-pin-name">{pin.name}</span>{' '}
                          <code class="try-bool-val">{checked ? 'true' : 'false'}</code>
                        </label>
                      </div>
                    )
                  }
                  return (
                    <div class="try-field" key={pin.name}>
                      <label class="field" for={fieldId}>
                        <span class="try-label-row">
                          <span class="try-pin-name">{pin.name}</span>{' '}
                          <span class="try-hint">{rangeHint(pin.bitWidth)}</span>
                        </span>
                        <input
                          id={fieldId}
                          inputMode="numeric"
                          autocomplete="off"
                          spellcheck={false}
                          value={String(rawInputs[pin.name] ?? '')}
                          aria-invalid={!!err}
                          aria-describedby={err ? errId : undefined}
                          onInput={(e) => updateInput(pin.name, e.currentTarget.value)}
                        />
                      </label>
                      {err && <p class="try-error" id={errId} role="alert">{formatTryError(err, lang)}</p>}
                    </div>
                  )
                })}
              </div>
            )}

            <div class="try-actions">
              {stateful ? (
                <>
                  <button type="submit" class="btn">{t.tryStep}</button>
                  <button type="button" class="btn second" onClick={handleReset}>{t.tryReset}</button>
                </>
              ) : (
                <>
                  <button type="submit" class="btn">{t.tryRun}</button>
                  {verify && (
                    <button type="button" class="btn second" disabled={verifying} onClick={handleVerify}>
                      {verifying ? t.tryVerifying : t.tryVerify}
                    </button>
                  )}
                </>
              )}
              <label class="try-raw-toggle">
                <span class="check">
                  <input type="checkbox" checked={showRaw} onChange={(e) => setShowRaw(e.currentTarget.checked)} />
                </span>
                <span>{t.tryShowBytes}</span>
              </label>
            </div>
          </form>

          <div class="try-results" aria-live="polite">
            {stateful && (
              <div class="try-state-bar">
                <span class="try-section-label">{t.tryStateLabel}</span>
                <span class="try-beat">{t.tryBeatCount(beat)}</span>
                <dl class="try-kv">
                  {currentStatePins.length > 0 ? (
                    currentStatePins.map((p) => (
                      <div key={p.name}>
                        <dt>{p.name}</dt>
                        <dd data-try-state={p.name}>{p.display}</dd>
                      </div>
                    ))
                  ) : (
                    <div>
                      <dt>{t.tryStateWord}</dt>
                      <dd data-try-state="word">{tryState.toString()}</dd>
                    </div>
                  )}
                </dl>
              </div>
            )}

            <div class="try-outputs-box">
              <span class="try-section-label">{t.tryOutputsLabel}</span>
              {stateful && !snapshot && <p class="try-note">{t.tryBeforeStep}</p>}
              <dl class="try-kv">
                {profile.outputs.map((pin) => {
                  const found = snapshot?.outputs.find((o) => o.name === pin.name)
                  return (
                    <div key={pin.name}>
                      <dt>{pin.name}</dt>
                      <dd data-try-output={pin.name}>{found ? found.display : '—'}</dd>
                    </div>
                  )
                })}
              </dl>
            </div>

            {showRaw && (
              <div class="try-raw">
                <dl class="try-raw-kv">
                  <div>
                    <dt>{t.tryRawIn}</dt>
                    <dd><code>{snapshot ? snapshot.inputHex : '—'}</code></dd>
                  </div>
                  <div>
                    <dt>{t.tryRawOut}</dt>
                    <dd><code>{snapshot ? snapshot.outputHex : '—'}</code></dd>
                  </div>
                  {stateful && (
                    <div>
                      <dt>{t.tryRawState}</dt>
                      <dd><code>{snapshot ? snapshot.nextStateHex : '—'}</code></dd>
                    </div>
                  )}
                </dl>
              </div>
            )}

            {verifyResult && (
              <div class={`try-verify ${verifyResult.matches ? 'match' : 'mismatch'}`} role="status">
                <span class="try-badge">{verifyResult.matches ? t.tryMatch : t.tryMismatch}</span>
                <span class="try-returned">{t.tryReturned}: <code>{verifyResult.hex}</code></span>
              </div>
            )}

            {verifyError && <p class="error" role="alert">{translateError(verifyError, lang)}</p>}
          </div>
        </div>
      )}
    </Panel>
  )
}

function Gas({ c, profile, measure, note, onMeasured }: { c: FlatCircuit; profile: PinProfile; measure: AppProps['measure']; note: string | null; onMeasured: (done: boolean) => void }) {
  const lang = useLang()
  const t = APP_TEXT[lang]
  const [report, setReport] = useState<GasReport | null>(null)
  const [stage, setStage] = useState('')
  const [error, setError] = useState('')
  const heavy = needsCompiler(profile)

  async function run() {
    setError('')
    setStage('Measuring…')
    try {
      setReport(await measure(c, profile, setStage))
      onMeasured(true)
    } catch (e) {
      setError(message(e))
    }
    setStage('')
  }
  // Examples carry a compiled harness, so their numbers can appear without a click.
  useEffect(() => {
    if (!heavy) run()
  }, [])

  const bar = (label: string, gas: number, cls: string) => (
    <div class="meter">
      <dt>{label}</dt>
      <dd><span class={`bar ${cls}`} style={`--w:${(100 * gas) / report!.liveGas}%`} />{n(gas)} {t.gasUnit}</dd>
    </div>
  )
  return (
    <Panel id="gas" step={4} title={t.gasTitle}>
      <div aria-live="polite">
        {report && (
          <>
            <dl>
              {bar(t.gasLive, report.liveGas, 'live')}
              {report.compiledGas !== null && bar(t.gasCompiled, report.compiledGas, 'compiled')}
            </dl>
            {report.compiledGas !== null && (
              <p>{t.gasSummary(Math.round(report.liveGas / report.compiledGas), report.matches, report.samples)}</p>
            )}
          </>
        )}
        {stage && <p>{translateStage(stage, lang)}</p>}
      </div>
      {error && <p class="error" role="alert">{translateError(error, lang)}</p>}
      {note && <p>{translateError(note, lang)}</p>}
      {!stage && (heavy || report || error) && (
        <p class="again">
          <button type="button" class={report ? 'btn outline' : 'btn'} onClick={run}>{report ? t.measureAgain : t.measureOnXLayer}</button>
          {heavy && <span>{t.downloadsCompiler}</span>}
        </p>
      )}
    </Panel>
  )
}

function Files({ files, rights }: { files: { tab: string; name: string; text: string; lang: Lang; kind: 'sol' | 'js' }[]; rights: boolean }) {
  const lang = useLang()
  const t = APP_TEXT[lang]
  const [tab, setTab] = useState(0)
  const [saved, setSaved] = useState('')
  const file = files[tab]!
  const html = useMemo(() => highlight(file.text, file.lang), [file.text])
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    const next = (tab + step + files.length) % files.length
    setTab(next)
    document.getElementById(`tab${next}`)?.focus()
  }
  function download() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([file.text], { type: 'text/plain' }))
    a.download = file.name
    a.click()
    URL.revokeObjectURL(a.href)
    setSaved(t.saved(file.name))
    setTimeout(() => setSaved(''), 2000)
  }
  return (
    <>
      <div class="code-top">
        <div role="tablist" aria-label={t.filesAria} onKeyDown={keys}>
          {files.map((f, i) => (
            <button type="button" role="tab" id={`tab${i}`} aria-selected={i === tab} aria-controls="file" tabIndex={i === tab ? 0 : -1} onClick={() => setTab(i)}>{f.tab}</button>
          ))}
        </div>
        <div class="fileactions">
          <span role="status">{saved}</span>
          <button type="button" class="copy" key={`copy${tab}-${lang}`} onClick={(e) => copyText(e.currentTarget, file.text)}>{t.copy}</button>
          <button type="button" class="copy" onClick={download}>{t.download}</button>
        </div>
      </div>
      <pre id="file" role="tabpanel" aria-labelledby={`tab${tab}`} tabIndex={0}><code dangerouslySetInnerHTML={{ __html: html }} /></pre>
      {file.kind === 'js' ? (
        <p class="run">
          {t.runJsNote}{' '}
          <a href="/docs/javascript">{t.jsDocsLink} →</a>
        </p>
      ) : (
        <>
          <p class="run">{t.runFoundry} <code>forge test --fork-url https://rpc.xlayer.tech</code></p>
          {rights && <p class="run">{t.rightsNote}</p>}
        </>
      )}
    </>
  )
}
