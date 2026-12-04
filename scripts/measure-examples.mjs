// Measures every example on mainnet state (read-only) and saves the numbers the site and README show,
// plus ready-compiled harnesses so the site can re-measure the examples without downloading a compiler.
import { readFileSync, writeFileSync } from 'node:fs'
import solc from 'solc'
import { getBlockNumber } from 'viem/actions'
import { harnessSource, loadCircuit, makeClient, measureGas, parseProfile, solcBytecode, solcJson } from '../src/core/index.ts'

const EXAMPLES = [
  ['seven-segment', 39, 'Seven-segment decoder'],
  ['multiplier8', 39, '8 × 8-bit multiplier'],
  ['adder16', 39, '16-bit adder'],
  ['rate-limiter-live', 222, 'Rate limiter'],
  ['mod3-counter', 0, 'Counter with memory'],
]
const client = makeClient()
const block = Number(await getBlockNumber(client))
const rows = []
const harnesses = {}
for (const [dir, processor, title] of EXAMPLES) {
  const profile = parseProfile(readFileSync(`examples/${dir}/pins.json`, 'utf8'))
  const { flat } = await loadCircuit(client, profile.circuit.processor, profile.circuit.circuitId)
  const h = harnessSource(flat, profile)
  const code = solcBytecode(solc.compile(solcJson(h)), h.contract)
  const r = await measureGas(client, flat, code)
  if (r.matches !== r.samples) throw new Error(`${dir}: modes disagree`)
  harnesses[`${profile.circuit.processor}#${profile.circuit.circuitId}`.toLowerCase()] = code
  rows.push({ dir, title, processor, circuitId: profile.circuit.circuitId, gates: flat.gates.length, live: r.liveGas, compiled: r.compiledGas })
  console.log(title, r)
}
writeFileSync('data/gas.json', JSON.stringify({ block, date: new Date().toISOString().slice(0, 10), rows }, null, 2) + '\n')
writeFileSync('data/harnesses.json', JSON.stringify(harnesses) + '\n')
