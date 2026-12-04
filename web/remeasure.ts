// Loaded only when someone presses "Measure again now".
import { getBlockNumber } from 'viem/actions'
import saved from '../data/gas.json'
import harnesses from '../data/harnesses.json'
import { makeClient } from '../src/core/chain.ts'
import { measureGas } from '../src/core/gas.ts'
import type { Hex } from '../src/core/netlist.ts'
import { EXAMPLES } from './app/examples.ts'

export async function remeasure() {
  const client = makeClient()
  const block = Number(await getBlockNumber(client))
  const rows = []
  for (const r of saved.rows) {
    const { processor } = EXAMPLES.find((e) => e.processor === String(r.processor) && e.circuitId === r.circuitId)!.profile.circuit
    const code = (harnesses as Record<string, string>)[`${processor}#${r.circuitId}`.toLowerCase()] as Hex
    const m = await measureGas(client, { gates: { length: r.gates } }, code)
    if (m.matches !== m.samples) throw new Error(`${r.title}: live and compiled answers differ`)
    rows.push({ dir: r.dir, live: m.liveGas, compiled: m.compiledGas! })
  }
  return { rows, block }
}
