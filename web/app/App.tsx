import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { LiveCircuit } from '../../src/core/chain.ts'
import type { GasReport } from '../../src/core/gas.ts'
import { generate } from '../../src/core/generate.ts'
import { evaluate, type FlatCircuit } from '../../src/core/netlist.ts'
import { defaultProfile, parseProfile, validateProfile, type Pin, type PinProfile } from '../../src/core/profile.ts'
import { createDie, type Die } from '../die.ts'
import { highlight, type Lang } from '../highlight.ts'
import { copyText } from '../tabs.ts'
import { circuitKey, exampleFor, EXAMPLES } from './examples.ts'
import { needsCompiler } from './measure.ts'

export interface AppProps {
  load: (processor: string, circuitId: string) => Promise<LiveCircuit>
  measure: (c: FlatCircuit, p: PinProfile, onStage: (s: string) => void) => Promise<GasReport>
  initial?: { processor: string; circuitId: string }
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

export function App({ load, measure, initial }: AppProps) {
  const [form, setForm] = useState(initial ?? { processor: '', circuitId: '' })
  const [busy, setBusy] = useState(!!initial)
  const [error, setError] = useState('')
  const [live, setLive] = useState<LiveCircuit | null>(null)
  const [profile, setProfile] = useState<PinProfile | null>(null)
  const [measured, setMeasured] = useState(false)
  const turn = useRef(0)

  async function open(processor: string, circuitId: string, imported?: PinProfile) {
    const mine = ++turn.current
    setForm({ processor, circuitId })
    setBusy(true)
    setError('')
    try {
      const c = await load(processor, circuitId)
      if (mine !== turn.current) return
      const key = circuitKey(c)
      const where = { chainId: 196, processor: c.processor, circuitId: String(c.circuitId) }
      const candidates = [imported, remembered(key), exampleFor(key)?.profile]
      const next = candidates.find((p) => p && (p === imported || !validateProfile(p, c.flat).length))
      if (!live || circuitKey(live) !== key) setMeasured(false)
      setLive(c)
      setProfile(next ? { ...next, circuit: where } : defaultProfile(`Circuit${c.circuitId}`, where, c.flat))
      history.replaceState(null, '', `?p=${encodeURIComponent(processor)}&c=${encodeURIComponent(circuitId)}`)
    } catch (e) {
      if (mine !== turn.current) return
      setLive(null)
      setError(message(e))
    }
    setBusy(false)
  }

  useEffect(() => {
    // Let the page paint before asking X Layer.
    if (initial) requestAnimationFrame(() => setTimeout(() => open(initial.processor, initial.circuitId)))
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
      <div class="board load-area" id="load">
        <div class="wrap">
          <Steps done={[!!live, ready, ready, measured]} />
          <form
            class="load"
            onSubmit={(e) => {
              e.preventDefault()
              open(form.processor, form.circuitId)
            }}
          >
            <label class="field grow">
              Processor number or address
              <input required autocomplete="off" spellcheck={false} placeholder="39" value={form.processor} onInput={(e) => setForm({ ...form, processor: e.currentTarget.value })} />
            </label>
            <label class="field">
              Circuit id
              <input required autocomplete="off" inputMode="numeric" placeholder="13" value={form.circuitId} onInput={(e) => setForm({ ...form, circuitId: e.currentTarget.value })} />
            </label>
            <button class="button" disabled={busy}>{busy ? 'Reading X Layer…' : 'Load circuit'}</button>
            <label class="text-link import">
              Import pins.json
              <input type="file" accept="application/json,.json" onChange={(e) => importFile(e.currentTarget)} />
            </label>
          </form>
          {error && (
            <div class="problem">
              <p class="error" role="alert">{error}</p>
              <p>Check the processor number and circuit id, or start from one of the live examples below.</p>
            </div>
          )}
          <p class="examples-title" id="ex">Live examples</p>
          <div class="examples" role="group" aria-labelledby="ex">
            {EXAMPLES.map((x) => {
              const now = !!live && circuitKey(live) === circuitKey(x.profile.circuit)
              return (
                <button type="button" aria-pressed={now} disabled={busy} onClick={() => open(x.processor, x.circuitId)}>
                  <b>{x.title}</b><span>{x.about}</span>
                </button>
              )
            })}
          </div>
        </div>
      </div>
      {!busy && !live && (
        <div class="wrap socket">
          <div><p>Your circuit's gates and pins appear here.</p></div>
        </div>
      )}
      {busy && !live && (
        <div class="wrap skeleton" role="status">
          <p>Reading the circuit from X Layer…</p>
          <i class="sk-chip" /><i /><i /><i />
        </div>
      )}
      {live && profile && (
        <div class={busy ? 'stale' : ''}>
          <Workbench key={circuitKey(live)} live={live} profile={profile} setProfile={setProfile} measure={measure} onMeasured={setMeasured} />
        </div>
      )}
    </>
  )
}

function Steps({ done }: { done: boolean[] }) {
  const current = done.indexOf(false)
  return (
    <ol class="steps" aria-label="Progress">
      {['Load', 'Name pins', 'Generate', 'Gas'].map((label, i) => {
        const reachable = i === 0 || done[0]
        const inner = <><i aria-hidden="true">{done[i] ? '✓' : i + 1}</i>{label}{done[i] && <span class="sr"> (done)</span>}</>
        return (
          <li class={done[i] ? 'done' : ''} aria-current={i === current ? 'step' : undefined}>
            {reachable ? <a href={['#load', '#pins', '#files', '#gas'][i]}>{inner}</a> : <span>{inner}</span>}
          </li>
        )
      })}
    </ol>
  )
}

/** The loaded circuit as a chip: one leg per bit, its real gates inside, your names along the edge. */
function Chip({ live, profile, bits, state, outputs, focus }: { live: LiveCircuit; profile: PinProfile; bits: bigint; state: bigint; outputs: bigint; focus: string }) {
  const c = live.flat
  const canvas = useRef<HTMLCanvasElement>(null)
  const die = useRef<Die | null>(null)
  useEffect(() => {
    die.current ??= createDie(canvas.current!, c, 'down')
    die.current.set(bits, state, c.gates.length > 5000 ? 0 : 450)
  }, [bits, state])

  const edge = (g: Group, count: number, v: bigint) => {
    const legs = (
      <svg class="pins">
        {Array.from({ length: count }, (_, i) => (
          <rect x={`${((i + 0.2) * 100) / count}%`} width={`${60 / count}%`} height="100%" class={(v >> BigInt(i)) & 1n ? 'on' : ''} />
        ))}
      </svg>
    )
    const names = (
      <div class="names">
        {profile[g].map((p, i) => (
          <span class={focus === `${g}${i}` ? 'hot' : ''} style={`left:${(100 * p.bitOffset) / count}%;width:${(100 * p.bitWidth) / count}%`}><b>{p.name}</b></span>
        ))}
      </div>
    )
    return count > 0 && (g === 'inputs' ? <>{names}{legs}</> : <>{legs}{names}</>)
  }
  const parts = [`${n(c.counts.nand)} NAND`, c.counts.latch && `${n(c.counts.latch)} LATCH`, c.counts.ref && `${n(c.counts.ref)} REF`].filter(Boolean).join(', ')
  return (
    <div class="chip" role="img" aria-label={`Chip with ${c.nIn} input pins and ${c.nOut} output pins, ${parts}`}>
      {edge('inputs', c.nIn, bits)}
      <div class="package">
        <canvas ref={canvas} />
        <p class="etch">Circuit {String(live.circuitId)}<span>{parts}</span></p>
      </div>
      {edge('outputs', c.nOut, outputs)}
    </div>
  )
}

interface BenchProps { live: LiveCircuit; profile: PinProfile; setProfile: (p: PinProfile) => void; measure: AppProps['measure']; onMeasured: (done: boolean) => void }

function Workbench({ live, profile, setProfile, measure, onMeasured }: BenchProps) {
  const c = live.flat
  const [bits, setBits] = useState(0n)
  const [state, setState] = useState(0n)
  const [focus, setFocus] = useState('')
  const [drag, setDrag] = useState<{ g: Group; i: number } | null>(null)
  const issues = validateProfile(profile, c)
  const result = evaluate(c, bits, state)
  const { output, failure } = useMemo(() => {
    if (issues.length) return { output: null, failure: '' }
    try {
      return { output: generate(c, profile), failure: '' }
    } catch (e) {
      return { output: null, failure: message(e) }
    }
  }, [profile])

  const setPins = (g: Group, pins: Pin[]) => setProfile({ ...profile, [g]: pins })
  const value = (v: bigint, p: Pin) => (v >> BigInt(p.bitOffset || 0)) & ((1n << BigInt(p.bitWidth || 1)) - 1n)
  const poke = (p: Pin, v: bigint) => {
    const mask = ((1n << BigInt(p.bitWidth)) - 1n) << BigInt(p.bitOffset)
    setBits((bits & ~mask) | ((v << BigInt(p.bitOffset)) & mask))
  }

  const bank = (g: Group, count: number) => {
    const pins = profile[g]
    const gap = firstGap(pins, count)
    const side = g === 'inputs' ? 'Input' : 'Output'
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
      <section class={`bank ${g}`} aria-label={`${side}s`}>
        <h2>{side}s<span>{count} {count === 1 ? 'bit' : 'bits'}</span></h2>
        {pins.length > 0 && <div class="pin heads" aria-hidden="true"><span /><span>Bits</span><span>Name</span><span>Type</span><span>Width</span><span>{g === 'inputs' ? 'Try' : 'Answer'}</span></div>}
        {pins.map((p, i) => {
          const bad = issues.find((x) => x.where === g && x.index === i)
          const label = `${side} ${i + 1}`
          return (
            <div class={`pin${drag?.g === g && drag.i === i ? ' dragging' : ''}`} key={i} data-pin={i} onFocusIn={() => setFocus(`${g}${i}`)} onFocusOut={() => setFocus('')}>
              <button
                type="button" class="grip" disabled={pins.length < 2}
                aria-label={`Move ${p.name || label}. Press the up or down arrow key`}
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
              <i class="leg" aria-hidden="true">{range(p)}</i>
              <input aria-label={`${label} name`} aria-invalid={!!bad} aria-describedby={bad ? `${g}-${i}-error` : undefined} spellcheck={false} autocomplete="off" value={p.name} onInput={(e) => edit(i, { name: e.currentTarget.value })} />
              <select
                aria-label={`${label} type`}
                value={p.type}
                onChange={(e) => edit(i, e.currentTarget.value === 'boolean' ? { type: 'boolean', bitWidth: 1 } : { type: 'uint' })}
              >
                <option value="boolean">bool</option>
                <option value="uint">uint</option>
              </select>
              <input
                aria-label={`${label} width in bits`}
                type="number" min={1} max={count} value={p.bitWidth}
                onChange={(e) => {
                  const w = Math.max(1, Math.min(count, Math.trunc(e.currentTarget.valueAsNumber) || 1))
                  edit(i, { bitWidth: w, type: w > 1 ? 'uint' : p.type })
                }}
              />
              <span class="small-label" aria-hidden="true">{g === 'inputs' ? 'Try' : 'Answer'}</span>
              {g === 'outputs' ? (
                <output aria-label={`${p.name} answer`}>{p.type === 'boolean' ? String(value(result.outputs, p) === 1n) : value(result.outputs, p).toString()}</output>
              ) : p.type === 'boolean' ? (
                <label class="check"><input type="checkbox" aria-label={`Try ${p.name}`} checked={value(bits, p) === 1n} onChange={(e) => poke(p, e.currentTarget.checked ? 1n : 0n)} /></label>
              ) : (
                <input
                  aria-label={`Try ${p.name}`} inputMode="numeric" autocomplete="off" value={value(bits, p).toString()}
                  onInput={(e) => {
                    const t = e.currentTarget.value.trim()
                    const v = /^\d{0,78}$/.test(t) ? BigInt(t || 0) : -1n
                    const ok = v >= 0n && v < 1n << BigInt(p.bitWidth)
                    if (ok) poke(p, v)
                    else e.currentTarget.value = value(bits, p).toString()
                  }}
                />
              )}
              <button type="button" class="remove" aria-label={`Remove ${p.name || label}`} onClick={() => setPins(g, pins.filter((_, k) => k !== i))}>×</button>
              {bad && <p class="pin-error" id={`${g}-${i}-error`}>{bad.message}</p>}
            </div>
          )
        })}
        {!count && <p>This circuit has no inputs. It runs on its own memory.</p>}
        {gap && (
          <p class="gap">
            {gap[0] === gap[1] ? `Bit ${gap[0]} has no name.` : `Bits ${gap[0]}–${gap[1]} have no name.`}{' '}
            <button
              type="button" class="text-link"
              onClick={() => {
                const taken = new Set(pins.map((p) => p.name))
                let k = pins.length
                while (taken.has(`pin${k}`)) k++
                const width = gap[1] - gap[0] + 1
                setPins(g, [...pins, { name: `pin${k}`, bitOffset: gap[0], bitWidth: width, type: width === 1 ? 'boolean' : 'uint' } as Pin].sort((a, b) => a.bitOffset - b.bitOffset))
              }}
            >
              Add a pin
            </button>
          </p>
        )}
      </section>
    )
  }

  return (
    <div class="wrap bench">
      <section id="pins" aria-label="Name pins">
        <div class="chip-head">
          <label>
            Library name
            <input spellcheck={false} autocomplete="off" value={profile.name} aria-invalid={issues.some((i) => i.where === 'name')} onInput={(e) => setProfile({ ...profile, name: e.currentTarget.value })} />
          </label>
          {c.nState > 0 && (
            <div class="memory">
              <p>Memory {profile.state.length ? profile.state.map((p) => <><span>{p.name}</span><output>{value(state, p).toString()}</output></>) : <output>{state.toString()}</output>}</p>
              <button type="button" class="button ghost" onClick={() => setState(result.state)}>Next beat</button>
              <button type="button" class="button ghost" onClick={() => setState(0n)}>Reset</button>
            </div>
          )}
          <p class="hint">Type test values below. Gold pins carry a 1.</p>
        </div>
        <Chip live={live} profile={profile} bits={bits} state={state} outputs={result.outputs} focus={focus} />
        <div class="banks">
          {bank('inputs', c.nIn)}
          {bank('outputs', c.nOut)}
        </div>
        {issues.filter((i) => i.index < 0).map((i) => <p class="error" role="alert">{i.message}</p>)}
      </section>
      {failure && <p class="error" role="alert">{failure}</p>}
      <div id="files">
        {output ? (
          <Files
            files={[
              { tab: 'Library', name: `${output.libraryName}.sol`, text: output.library, lang: 'sol' },
              { tab: 'Test', name: `${output.libraryName}.t.sol`, text: output.test, lang: 'sol' },
              { tab: 'Pins', name: 'pins.json', text: output.profile, lang: 'json' },
              { tab: 'Read me', name: 'README.md', text: output.readme, lang: 'md' },
            ]}
            rights={!output.compiledUnavailable}
          />
        ) : (
          !failure && <p class="waiting">Fix the marked pins to see the code.</p>
        )}
      </div>
      <div id="gas">{output && <Gas c={c} profile={profile} measure={measure} note={output.compiledUnavailable} onMeasured={onMeasured} />}</div>
    </div>
  )
}

function Gas({ c, profile, measure, note, onMeasured }: { c: FlatCircuit; profile: PinProfile; measure: AppProps['measure']; note: string | null; onMeasured: (done: boolean) => void }) {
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
      <dd><span class={`bar ${cls}`} style={`--w:${(100 * gas) / report!.liveGas}%`} />{n(gas)} gas</dd>
    </div>
  )
  return (
    <section class="gasbox" aria-label="Gas">
      <h2>Gas per call</h2>
      <div aria-live="polite">
        {report && (
          <>
            <dl>
              {bar('Live', report.liveGas, 'live')}
              {report.compiledGas !== null && bar('Compiled', report.compiledGas, 'compiled')}
            </dl>
            {report.compiledGas !== null && (
              <p>
                Compiled mode uses {Math.round(report.liveGas / report.compiledGas)}× less gas. The two modes agreed on {report.matches} of {report.samples} sampled calls.
              </p>
            )}
          </>
        )}
        {stage && <p>{stage}</p>}
      </div>
      {error && <p class="error" role="alert">{error}</p>}
      {note && <p>{note}</p>}
      {!stage && (heavy || report || error) && (
        <p class="again">
          <button type="button" class="button" onClick={run}>{report ? 'Measure again' : 'Measure gas on X Layer'}</button>
          {heavy && <span>Downloads the Solidity compiler (8 MB).</span>}
        </p>
      )}
    </section>
  )
}

function Files({ files, rights }: { files: { tab: string; name: string; text: string; lang: Lang }[]; rights: boolean }) {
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
    setSaved(`Saved ${file.name}`)
    setTimeout(() => setSaved(''), 2000)
  }
  return (
    <section class="files" aria-label="Generated files">
      <div class="files-head">
        <h2>Your Solidity</h2>
        <p>Put the first three in your Foundry project, then run <code>forge test --fork-url https://rpc.xlayer.tech</code></p>
      </div>
      <div class="code-panel">
        <div class="code-top">
          <div role="tablist" aria-label="Generated files" onKeyDown={keys}>
            {files.map((f, i) => (
              <button type="button" role="tab" id={`tab${i}`} aria-selected={i === tab} aria-controls="file" tabIndex={i === tab ? 0 : -1} onClick={() => setTab(i)}>{f.tab}</button>
            ))}
          </div>
          <div class="fileactions">
            <span role="status">{saved}</span>
            <button type="button" class="copy" key={`copy${tab}`} onClick={(e) => copyText(e.currentTarget, file.text)}>Copy</button>
            <button type="button" class="copy" onClick={download}>Download</button>
          </div>
        </div>
        <pre id="file" role="tabpanel" aria-labelledby={`tab${tab}`} tabIndex={0}><code dangerouslySetInnerHTML={{ __html: html }} /></pre>
      </div>
      {rights && <p class="rights">Compiled mode copies this circuit's logic into your code. If someone else designed it, check that you may reuse it.</p>}
    </section>
  )
}
