// Read-only checks against X Layer mainnet. Skip with PINOUT_OFFLINE=1.
import solc from 'solc'
import { call, getCode, multicall, readContract } from 'viem/actions'
import { describe, expect, it } from 'vitest'
import saved from '../data/netlists.json'
import compareSetRaw from '../data/compare-set.json'
import deployed from '../deployments/xlayer.json'
// @ts-expect-error plain JavaScript module
import { compileVault, vaultData } from '../scripts/mainnet.mjs'
import { circuitsAbi, evaluate, expandCompareSet, harnessSource, loadCircuit, makeClient, measureGas, netlistHashOf, packBits, solcBytecode, solcJson, unpackBits, defaultProfile, type CompareSetFile, type Hex } from '../src/core/index.ts'

const client = makeClient()
const MULTICALL = '0xcA11bde05977b3631167028862bE2a173976CA11'
const rnd = (bits: number) => {
  let v = 0n
  for (let i = 0; i < bits; i++) if (Math.random() < 0.5) v |= 1n << BigInt(i)
  return v
}

describe.skipIf(process.env.PINOUT_OFFLINE)('X Layer mainnet', () => {
  for (const [processor, id] of [['12', '5'], ['29', '6'], ['39', '5'], ['101', '9'], ['29', '4']] as const)
    it(`evaluator matches eval on processor ${processor} #${id}`, async () => {
      const { flat, processor: address, circuitId } = await loadCircuit(client, processor, id)
      const inputs = Array.from({ length: flat.gates.length > 1000 ? 8 : 32 }, () => rnd(flat.nIn))
      const replies = await multicall(client, {
        multicallAddress: MULTICALL,
        batchSize: 0,
        allowFailure: false,
        contracts: inputs.map((x) => ({ address, abi: circuitsAbi, functionName: 'eval', args: [circuitId, packBits(x, flat.nIn)] }) as const),
      })
      replies.forEach((r, i) => expect(unpackBits(r as string, flat.nOut)).toBe(evaluate(flat, inputs[i]!).outputs))
    })

  it('evaluator matches step through LATCH and REF (processor 0 #4)', async () => {
    const { flat, processor: address, circuitId } = await loadCircuit(client, '0', '4')
    expect(flat.counts.ref).toBe(1)
    let state = 0n
    for (let k = 0; k < 4; k++) {
      const [s, y] = await readContract(client, { address, abi: circuitsAbi, functionName: 'step', args: [circuitId, packBits(state, 2), '0x'] })
      const r = evaluate(flat, 0n, state)
      expect([unpackBits(s, 2), unpackBits(y, 1)]).toEqual([r.state, r.outputs])
      state = r.state
    }
  })

  it('measures live and compiled gas on real state', async () => {
    const { flat, processor, circuitId } = await loadCircuit(client, '39', '5')
    const h = harnessSource(flat, defaultProfile('Seg', { chainId: 196, processor, circuitId: String(circuitId) }, flat))
    const r = await measureGas(client, flat, solcBytecode(solc.compile(solcJson(h)), h.contract))
    expect(r.matches).toBe(r.samples)
    expect(r.liveGas).toBeGreaterThan(20 * r.compiledGas!)
  })

  it('the saved netlists are the ones on chain', async () => {
    for (const s of Object.values(saved)) expect((await loadCircuit(client, s.processor, s.id)).netlist).toBe(s.netlist)
  })

  it('the comparison set netlist hashes match X Layer mainnet', async () => {
    const set = expandCompareSet(compareSetRaw as unknown as CompareSetFile)
    const replies = await multicall(client, {
      multicallAddress: MULTICALL,
      batchSize: 0,
      allowFailure: false,
      contracts: set.entries.map((e) => ({
        address: e.address,
        abi: circuitsAbi,
        functionName: 'netlist',
        args: [BigInt(e.circuitId)],
      }) as const),
    })
    replies.forEach((raw, i) => {
      expect(netlistHashOf(raw as Hex)).toBe(set.entries[i]!.netlistHash)
    })
  })

  it('the deployed vault is exactly the source in this repo', async () => {
    const { data } = await call(client, { data: vaultData(compileVault(), BigInt(deployed.circuitId)) })
    expect(data).toBe(await getCode(client, { address: deployed.vault as `0x${string}` }))
  })

  it('explains a missing circuit and a missing processor', async () => {
    await expect(loadCircuit(client, '12', '99999')).rejects.toThrow('was not found')
    await expect(loadCircuit(client, '999999', '1')).rejects.toThrow('does not exist')
  })
})
