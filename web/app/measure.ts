import type { PublicClient } from 'viem'
import { harnessSource, measureGas, solcBytecode, solcJson, type GasReport } from '../../src/core/gas.ts'
import type { FlatCircuit, Hex } from '../../src/core/netlist.ts'
import type { PinProfile } from '../../src/core/profile.ts'
import { circuitKey, exampleFor } from './examples.ts'

const layout = (p: PinProfile) =>
  JSON.stringify([p.inputs, p.outputs].map((g) => g.map(({ bitOffset, bitWidth, type }) => [bitOffset, bitWidth, type])))

/** Examples ship with a compiled harness. Anything else downloads the Solidity compiler first. */
export const needsCompiler = (p: PinProfile) => {
  const ex = exampleFor(circuitKey(p.circuit))
  return !ex || layout(ex.profile) !== layout(p)
}

function compile(input: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const worker = new Worker('/solc-worker.js')
    const done = (f: () => void) => (worker.terminate(), f())
    worker.onmessage = (e) => done(() => resolve(e.data))
    worker.onerror = () => done(() => reject(new Error('The Solidity compiler could not start in this browser')))
    worker.postMessage(input)
  })
}

export async function measure(client: PublicClient, c: FlatCircuit, profile: PinProfile, onStage: (s: string) => void): Promise<GasReport> {
  let code: Hex
  if (needsCompiler(profile)) {
    onStage('Compiling your library…')
    const h = harnessSource(c, profile)
    code = solcBytecode(await compile(solcJson(h)), h.contract)
  } else {
    const all = (await import('../../data/harnesses.json')).default as Record<string, string>
    code = all[circuitKey(profile.circuit)] as Hex
  }
  onStage('Running both modes on X Layer state…')
  return measureGas(client, c, code)
}
