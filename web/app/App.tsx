import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { LiveCircuit } from '../../src/core/chain.ts'
import type { GasReport } from '../../src/core/gas.ts'
import { generate } from '../../src/core/generate.ts'
import { evaluate, type FlatCircuit } from '../../src/core/netlist.ts'
import { defaultProfile, parseProfile, validateProfile, type Pin, type PinProfile } from '../../src/core/profile.ts'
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
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [live, setLive] = useState<LiveCircuit | null>(null)
  const [profile, setProfile] = useState<PinProfile | null>(null)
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
    if (initial) open(initial.processor, initial.circuitId)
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

  return (
    <>
      <form
        class="load"
        onSubmit={(e) => {
          e.preventDefault()
          open(form.processor, form.circuitId)
        }}
      >
        <label class="field grow">
          Processor number or address
          <input required autocomplete="off" spellcheck={false} value={form.processor} onInput={(e) => setForm({ ...form, processor: e.currentTarget.value })} />
        </label>
        <label class="field">
          Circuit id
          <input required autocomplete="off" inputMode="numeric" value={form.circuitId} onInput={(e) => setForm({ ...form, circuitId: e.currentTarget.value })} />
        </label>
        <button class="button" disabled={busy}>{busy ? 'Reading X Layer…' : 'Load circuit'}</button>
      </form>
      <div class="examples">
        <span id="ex">Live examples</span>
        <div role="group" aria-labelledby="ex">
          {EXAMPLES.map((x) => (
            <button type="button" class="plain" disabled={busy} onClick={() => open(x.processor, x.circuitId)}>{x.title}</button>
          ))}
        </div>
        <label class="plain import">
          Import pins.json
          <input type="file" accept="application/json,.json" onChange={(e) => importFile(e.currentTarget)} />
        </label>
      </div>
      {error && <p class="error" role="alert">{error}</p>}
      {live && profile && <Workbench key={circuitKey(live)} live={live} profile={profile} setProfile={setProfile} measure={measure} />}
    </>
  )
}

function Workbench({ live, profile, setProfile, measure }: { live: LiveCircuit; profile: PinProfile; setProfile: (p: PinProfile) => void; measure: AppProps['measure'] }) {
  const c = live.flat
  const [bits, setBits] = useState(0n)
  const [state, setState] = useState(0n)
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
    return (
      <section class={`bank ${g}`} aria-label={`${side}s`}>
        <h2>{side}s</h2>
        {pins.length > 0 && <div class="pin heads" aria-hidden="true"><span>Name</span><span>Type</span><span>Bits</span><span>{g === 'inputs' ? 'Try' : 'Answer'}</span></div>}
        {pins.map((p, i) => {
          const bad = issues.find((x) => x.where === g && x.index === i)
          const label = `${side} ${i + 1}`
          return (
            <div class="pin" key={i}>
              <input aria-label={`${label} name`} aria-invalid={!!bad} spellcheck={false} autocomplete="off" value={p.name} onInput={(e) => edit(i, { name: e.currentTarget.value })} />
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
              <i class="leg" aria-hidden="true" data-unit={p.bitWidth === 1 ? 'bit' : 'bits'}>{range(p)}</i>
              {bad && <p class="pin-error">{bad.message}</p>}
            </div>
          )
        })}
        {!count && <p>This circuit has no inputs. It runs on its own memory.</p>}
        {gap && (
          <p class="gap">
            {gap[0] === gap[1] ? `Bit ${gap[0]} has no name.` : `Bits ${gap[0]}–${gap[1]} have no name.`}{' '}
            <button
              type="button" class="plain"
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
    <>
      <div class="diagram">
        {bank('inputs', c.nIn)}
        <div class="body">
          <label>
            Library name
            <input spellcheck={false} autocomplete="off" value={profile.name} aria-invalid={issues.some((i) => i.where === 'name')} onInput={(e) => setProfile({ ...profile, name: e.currentTarget.value })} />
          </label>
          <p>{n(c.counts.nand)} NAND{c.counts.latch ? `, ${n(c.counts.latch)} LATCH` : ''}{c.counts.ref ? `, ${n(c.counts.ref)} REF` : ''}</p>
          {c.nState > 0 && (
            <div class="memory">
              <p>Memory <output>{state.toString()}</output></p>
              <button type="button" onClick={() => setState(result.state)}>Next beat</button>
              <button type="button" onClick={() => setState(0n)}>Reset</button>
            </div>
          )}
        </div>
        {bank('outputs', c.nOut)}
      </div>
      {issues.filter((i) => i.index < 0).map((i) => <p class="error" role="alert">{i.message}</p>)}
      {failure && <p class="error" role="alert">{failure}</p>}
      {output && <Gas c={c} profile={profile} measure={measure} note={output.compiledUnavailable} />}
      {output ? (
        <Files
          files={[
            { tab: 'Library', name: `${output.libraryName}.sol`, text: output.library },
            { tab: 'Test', name: `${output.libraryName}.t.sol`, text: output.test },
            { tab: 'Pins', name: 'pins.json', text: output.profile },
            { tab: 'Read me', name: 'README.md', text: output.readme },
          ]}
          rights={!output.compiledUnavailable}
        />
      ) : (
        !failure && <p class="waiting">Fix the marked pins to see the code.</p>
      )}
    </>
  )
}

function Gas({ c, profile, measure, note }: { c: FlatCircuit; profile: PinProfile; measure: AppProps['measure']; note: string | null }) {
  const [report, setReport] = useState<GasReport | null>(null)
  const [stage, setStage] = useState('')
  const [error, setError] = useState('')
  const heavy = needsCompiler(profile)

  async function run() {
    setError('')
    setStage('Measuring…')
    try {
      setReport(await measure(c, profile, setStage))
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
          <button type="button" class="plain" onClick={run}>{report ? 'Measure again' : 'Measure gas on X Layer'}</button>
          {heavy && <span>Downloads the Solidity compiler (8 MB).</span>}
        </p>
      )}
    </section>
  )
}

function Files({ files, rights }: { files: { tab: string; name: string; text: string }[]; rights: boolean }) {
  const [tab, setTab] = useState(0)
  const [copied, setCopied] = useState('')
  const file = files[tab]!
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key]
    if (!step) return
    const next = (tab + step + files.length) % files.length
    setTab(next)
    document.getElementById(`tab${next}`)?.focus()
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(file.text)
      setCopied('Copied')
    } catch {
      setCopied('Copy was blocked. Use Download instead')
    }
    setTimeout(() => setCopied(''), 2000)
  }
  function download() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([file.text], { type: 'text/plain' }))
    a.download = file.name
    a.click()
    URL.revokeObjectURL(a.href)
  }
  return (
    <section class="files" aria-label="Generated files">
      <div class="filebar">
        <div role="tablist" aria-label="Generated files" onKeyDown={keys}>
          {files.map((f, i) => (
            <button type="button" role="tab" id={`tab${i}`} aria-selected={i === tab} aria-controls="file" tabIndex={i === tab ? 0 : -1} onClick={() => setTab(i)}>{f.tab}</button>
          ))}
        </div>
        <div class="fileactions">
          <span role="status">{copied}</span>
          <button type="button" class="button" onClick={copy}>Copy</button>
          <button type="button" class="button quiet" onClick={download}>Download</button>
        </div>
      </div>
      <pre class="code" id="file" role="tabpanel" aria-labelledby={`tab${tab}`} tabIndex={0}><code>{file.text}</code></pre>
      {rights && <p class="rights">Compiled mode copies this circuit's logic into your code. If someone else designed it, check that you may reuse it.</p>}
    </section>
  )
}
