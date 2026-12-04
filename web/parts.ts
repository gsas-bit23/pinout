// HTML written at build time: the gas chart, the code samples and the pin diagrams.
import { highlight, type Lang } from './highlight.ts'

export const n = (x: number) => x.toLocaleString('en')

export interface GasRow {
  dir: string
  title: string
  processor: number
  circuitId: string
  gates: number
  live: number
  compiled: number
}

const LINEAR_MAX = 1_600_000
const LOG_MIN = 100
const LOG_MAX = 2_000_000
/** Bar length on each scale, as a percentage of the plot. */
export const linear = (gas: number) => (100 * gas) / LINEAR_MAX
export const log = (gas: number) => (100 * Math.log(gas / LOG_MIN)) / Math.log(LOG_MAX / LOG_MIN)
export const barStyle = (gas: number) => `--lin:${linear(gas).toFixed(2)};--log:${log(gas).toFixed(2)}`
export const ratio = (r: { live: number; compiled: number }) => `${Math.round(r.live / r.compiled)}×`

export function gasChart(rows: GasRow[]): string {
  const ticks = (scale: string, at: (g: number) => number, values: number[]) =>
    `<div class="ticks ${scale}" aria-hidden="true">${values
      .map((g) => `<i style="left:${at(g).toFixed(2)}%">${g >= 1e6 ? `${g / 1e6}M` : g >= 1000 ? `${g / 1000}K` : g}</i>`)
      .join('')}</div>`
  return `<ul class="bars">${rows
    .map(
      (r) => `
  <li data-row="${r.dir}">
    <div class="bar-name"><a href="/app/?p=${r.processor}&amp;c=${r.circuitId}">${r.title}</a><span>${n(r.gates)} gates</span></div>
    <div class="plot">
      <div class="bar live" style="${barStyle(r.live)}"><i></i><span><span class="sr">Live </span><b>${n(r.live)}</b></span></div>
      <div class="bar compiled" style="${barStyle(r.compiled)}"><i></i><span><span class="sr">Compiled </span><b>${n(r.compiled)}</b></span></div>
    </div>
    <p class="ratio"><b>${ratio(r)}</b> less</p>
  </li>`,
    )
    .join('')}
</ul>
<div class="axis">${ticks('lin', linear, [0, 500_000, 1_000_000, 1_500_000])}${ticks('log', log, [100, 1000, 10_000, 100_000, 1_000_000])}</div>`
}

export const gasTable = (rows: GasRow[]) => `<table class="data">
<caption>Gas for one call, by circuit</caption>
<thead><tr><th scope="col">Circuit</th><th scope="col">Gates</th><th scope="col">Live gas</th><th scope="col">Compiled gas</th><th scope="col">Less gas</th></tr></thead>
<tbody>${rows
  .map((r) => `<tr data-row="${r.dir}"><th scope="row">${r.title}</th><td>${n(r.gates)}</td><td>${n(r.live)}</td><td>${n(r.compiled)}</td><td>${ratio(r)}</td></tr>`)
  .join('')}</tbody></table>`

const cut = (text: string, from: string, to?: string) => {
  const a = text.indexOf(from)
  const b = to ? text.indexOf(to, a) : text.length
  if (a < 0 || b < 0) throw new Error(`Sample marker missing: ${a < 0 ? from : to}`)
  return text.slice(a, b)
}

export interface Sample {
  id: string
  tab: string
  file: string
  lang: Lang
  code: string
}

/** Excerpts of the files Pinout really generated for the 16-bit adder. */
export function samples(read: (path: string) => string): Sample[] {
  const lib = read('examples/adder16/Adder16Pinout.sol')
  const test = read('examples/adder16/Adder16Pinout.t.sol')
  return [
    { id: 'library', tab: 'Library', file: 'Adder16Pinout.sol', lang: 'sol', code: `${cut(lib, 'library Adder16Pinout', '    /// @dev TAP-02 packing').trimEnd()}\n\n    // then the packing helpers and all 447 gates as plain Solidity\n}` },
    { id: 'test', tab: 'Foundry test', file: 'Adder16Pinout.t.sol', lang: 'sol', code: `${cut(test, 'import {Test}', '    struct Vector')}${cut(test, '    function _live', '    /// Expected values')}${cut(test, '    /// Random inputs')}`.trimEnd() },
    { id: 'cli', tab: 'Command line', file: 'Terminal', lang: 'sh', code: read('data/cli-sample.txt').trimEnd() },
    { id: 'profile', tab: 'Pin profile', file: 'pins.json', lang: 'json', code: read('examples/adder16/pins.json').trimEnd() },
  ]
}

export const codeTabs = (list: Sample[]) => `<div class="code-top">
  <div role="tablist" aria-label="Code samples">${list
    .map((s, i) => `<button type="button" role="tab" id="t-${s.id}" aria-controls="p-${s.id}" aria-selected="${!i}"${i ? ' tabindex="-1"' : ''}>${s.tab}</button>`)
    .join('')}</div>
  <button type="button" class="copy" data-copy>Copy<span class="sr"> file</span></button>
</div>
${list
  .map((s, i) => `<div role="tabpanel" id="p-${s.id}" aria-labelledby="t-${s.id}" tabindex="0"${i ? ' hidden' : ''}><pre><code>${highlight(s.code, s.lang)}</code></pre></div>`)
  .join('\n')}`

/** A row of package pins, one per bit. Lit pins carry a 1. */
export const pins = (count: number, value: bigint, label: string) =>
  `<svg class="pins" role="img" aria-label="${label}"><title>${label}</title>${Array.from({ length: count }, (_, i) => {
    const w = 100 / count
    return `<rect x="${(i * w + w * 0.2).toFixed(3)}%" width="${(w * 0.6).toFixed(3)}%" height="100%"${(value >> BigInt(i)) & 1n ? ' class="on"' : ''}/>`
  }).join('')}</svg>`

export interface Tapeout {
  processor: string
  processorNumber: number
  circuitId: string
  mintNandTx: string
  mintLatchTx: string
  tapeoutTx: string
  vault: string
  vaultTx: string
  totalCostOkb: string
}

/** What is on X Layer mainnet, linked to the block explorer. */
export function tapeoutTable(t: Tapeout) {
  const link = (kind: 'tx' | 'address', hash: string) =>
    `<a href="https://www.oklink.com/xlayer/${kind}/${hash}"><code>${hash.slice(0, 8)}…${hash.slice(-6)}</code></a>`
  const rows = [
    [`Processor ${t.processorNumber}`, link('address', t.processor)],
    ['Mint 24 NAND', link('tx', t.mintNandTx)],
    ['Mint 2 LATCH', link('tx', t.mintLatchTx)],
    [`Tape out circuit #${t.circuitId}`, link('tx', t.tapeoutTx)],
    ['Deploy the vault', link('tx', t.vaultTx)],
    ['Vault contract', link('address', t.vault)],
    ['Total cost', `${t.totalCostOkb} OKB`],
  ]
  return `<table class="data"><caption>On the block explorer</caption><tbody>${rows
    .map(([name, v]) => `<tr><th scope="row">${name}</th><td>${v}</td></tr>`)
    .join('')}</tbody></table>`
}

const SEGMENTS = {
  a: 'M14 8h32l-6 7H20z', b: 'M49 11v34l-4 4-5-5V18z', c: 'M49 55v34l-9-7V56l5-5z', d: 'M14 92h32l-6-7H20z',
  e: 'M11 55v34l9-7V56l-5-5z', f: 'M11 11v34l4 4 5-5V18z', g: 'M17 50l4-4h18l4 4-4 4H21z',
}
export const SEGMENT_NAMES = Object.keys(SEGMENTS)

/** The probe: real buttons for the input pins, the die in the middle, named outputs and a display on the right. */
export const probe = () => `<div class="probe" id="probe" role="group" aria-label="Seven-segment decoder, processor 39 circuit 5">
  <div class="leads in" role="group" aria-label="Input pins">${[0, 1, 2, 3]
    .map((i) => `<button type="button" role="switch" aria-checked="false" data-bit="${i}" aria-label="digit, bit ${i}"><span class="lead-name">digit<sub>${i}</sub></span><b>0</b><i class="leg">${i}</i></button>`)
    .join('')}</div>
  <div class="package"><canvas aria-hidden="true"></canvas><p class="etch">39-5<span>93 NAND</span></p></div>
  <ul class="leads out" aria-label="Output pins">${SEGMENT_NAMES.map(
    (s, i) => `<li data-bit="${i}" tabindex="0"><i class="leg">${i}</i><b>0</b><span class="lead-name">${s}</span></li>`,
  ).join('')}</ul>
  <svg class="display" viewBox="0 0 60 100" role="img" aria-labelledby="seg-title seg-desc"><title id="seg-title">Seven-segment display</title><desc id="seg-desc">Each output pin lights one bar.</desc>${Object.entries(SEGMENTS)
    .map(([s, d]) => `<path data-seg="${s}" d="${d}"/>`)
    .join('')}</svg>
  <p class="pin-info" id="pin-info">Point at a pin to see its bit offset and width.</p>
</div>`
