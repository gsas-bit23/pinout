import { transformSync } from 'esbuild'
import { readFileSync } from 'node:fs'
import { encodeFunctionData, encodeFunctionResult } from 'viem'
import { describe, expect, it } from 'vitest'
import savedNetlists from '../data/netlists.json'
import extraNetlists from './fixtures/extra-netlists.json'
import {
  circuitsAbi,
  decodeNetlist,
  evaluate,
  flatten,
  generateJs,
  packBits,
  parseProfile,
  refKey,
  vectors,
  type FlatCircuit,
  type Hex,
  type Pin,
  type PinProfile,
  type RefMap,
} from '../src/core/index.ts'

const read = (p: string) => readFileSync(p, 'utf8')

function loadExampleCircuits(): { key: string; flat: FlatCircuit; profile: PinProfile }[] {
  const adderFlat = flatten(decodeNetlist(savedNetlists.adder.netlist, savedNetlists.adder.nIn, savedNetlists.adder.nOut))
  const segFlat = flatten(decodeNetlist(savedNetlists.segment.netlist, savedNetlists.segment.nIn, savedNetlists.segment.nOut))
  const limFlat = flatten(decodeNetlist(savedNetlists.limiter.netlist, savedNetlists.limiter.nIn, savedNetlists.limiter.nOut))
  const mulFlat = flatten(decodeNetlist(extraNetlists.multiplier.netlist, extraNetlists.multiplier.nIn, extraNetlists.multiplier.nOut))

  const mod3Refs: RefMap = new Map()
  for (const r of extraNetlists.mod3.refs) {
    mod3Refs.set(refKey(r.cpu, BigInt(r.id)), decodeNetlist(r.netlist, r.nIn, r.nOut))
  }
  const mod3Flat = flatten(decodeNetlist(extraNetlists.mod3.netlist, extraNetlists.mod3.nIn, extraNetlists.mod3.nOut), mod3Refs)

  return [
    { key: 'adder16', flat: adderFlat, profile: parseProfile(read('examples/adder16/pins.json')) },
    { key: 'multiplier8', flat: mulFlat, profile: parseProfile(read('examples/multiplier8/pins.json')) },
    { key: 'seven-segment', flat: segFlat, profile: parseProfile(read('examples/seven-segment/pins.json')) },
    { key: 'rate-limiter-live', flat: limFlat, profile: parseProfile(read('examples/rate-limiter-live/pins.json')) },
    { key: 'mod3-counter', flat: mod3Flat, profile: parseProfile(read('examples/mod3-counter/pins.json')) },
  ]
}

const maskOf = (pins: Pin[]) => pins.reduce((m, p) => m | (((1n << BigInt(p.bitWidth)) - 1n) << BigInt(p.bitOffset)), 0n)

async function importCode(code: string, loader: 'ts' | 'js') {
  const js = loader === 'ts' ? transformSync(code, { loader: 'ts', format: 'esm', target: 'es2022' }).code : code
  const url = `data:text/javascript;base64,${Buffer.from(js, 'utf8').toString('base64')}`
  return await import(/* @vite-ignore */ url)
}

const EXAMPLES = loadExampleCircuits()

describe('JavaScript & TypeScript generator (offline parity + overflow + ABI)', () => {
  for (const { key, flat, profile } of EXAMPLES) {
    it(`executes generated TS and JS for ${key} with exact vector, ABI, and overflow parity`, async () => {
      const gen = generateJs(flat, profile)
      const tsMod = await importCode(gen.typescript, 'ts')
      const jsMod = await importCode(gen.javascript, 'js')

      const inMask = maskOf(profile.inputs)
      const outMask = maskOf(profile.outputs)
      const stateMask = maskOf(profile.state)
      const vecs = vectors(flat, inMask)

      for (const mod of [tsMod, jsMod]) {
        expect(mod.PROCESSOR).toBe(profile.circuit.processor)
        expect(mod.CIRCUIT_ID).toBe(BigInt(profile.circuit.circuitId))

        // 1. Check every single vector (including 0, all-ones, single bits, random)
        for (const v of vecs) {
          if (profile.inputs.length > 0) {
            const unpackedIn = mod.unpackInputs(v.inputs)
            expect(mod.packInputs(unpackedIn)).toBe(v.inputs)
            expect(mod.packBits(mod.packInputs(unpackedIn), flat.nIn)).toBe(packBits(v.inputs, flat.nIn))
            expect(mod.unpackBits(mod.packBits(v.inputs, flat.nIn), flat.nIn)).toBe(v.inputs)
          }

          const expectedOut = v.outputs & outMask
          const unpackedOut = mod.unpackOutputs(expectedOut)
          expect(mod.packOutputs(unpackedOut)).toBe(expectedOut)

          if (profile.state.length > 0) {
            const stMasked = v.newState & stateMask
            expect(mod.packState(mod.unpackState(stMasked))).toBe(stMasked)
          }

          // 2. Verify mocked fetch JSON-RPC calldata matches viem byte-for-byte & decodes response accurately
          const inHex = packBits(v.inputs, flat.nIn)
          const outHex = packBits(v.outputs, flat.nOut)
          const stInHex = packBits(v.state, flat.nState)
          const stOutHex = packBits(v.newState, flat.nState)

          const expectedCalldata =
            flat.nState > 0
              ? encodeFunctionData({
                  abi: circuitsAbi,
                  functionName: 'step',
                  args: [BigInt(profile.circuit.circuitId), stInHex, inHex],
                })
              : encodeFunctionData({
                  abi: circuitsAbi,
                  functionName: 'eval',
                  args: [BigInt(profile.circuit.circuitId), inHex],
                })

          const encodedResult =
            flat.nState > 0
              ? encodeFunctionResult({
                  abi: circuitsAbi,
                  functionName: 'step',
                  result: [stOutHex, outHex],
                })
              : encodeFunctionResult({
                  abi: circuitsAbi,
                  functionName: 'eval',
                  result: outHex,
                })

          let seenTo = ''
          let seenData = ''
          const mockFetch = async (_url: string, init?: RequestInit) => {
            const body = JSON.parse(String(init?.body))
            expect(body.method).toBe('eth_call')
            seenTo = body.params[0].to
            seenData = body.params[0].data
            return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: encodedResult }), {
              status: 200,
              headers: { 'content-type': 'application/json' },
            })
          }

          if (flat.nState > 0) {
            const res =
              profile.inputs.length > 0
                ? await mod.step(v.state, mod.unpackInputs(v.inputs), { fetch: mockFetch, rpcUrl: 'https://mock.local' })
                : await mod.step(v.state, { fetch: mockFetch, rpcUrl: 'https://mock.local' })
            expect(seenTo).toBe(profile.circuit.processor)
            expect(seenData).toBe(expectedCalldata)
            expect(res.newState).toBe(v.newState)
            expect(mod.packOutputs(res.outputs)).toBe(expectedOut)
          } else {
            const out =
              profile.inputs.length > 0
                ? await mod.evaluate(mod.unpackInputs(v.inputs), { fetch: mockFetch, rpcUrl: 'https://mock.local' })
                : await mod.evaluate({ fetch: mockFetch, rpcUrl: 'https://mock.local' })
            expect(seenTo).toBe(profile.circuit.processor)
            expect(seenData).toBe(expectedCalldata)
            expect(mod.packOutputs(out)).toBe(expectedOut)
          }
        }

        // 3. Overflow & bad-type rejection parity
        if (profile.inputs.length > 0) {
          const valid = mod.unpackInputs(0n)
          for (const pin of profile.inputs) {
            if (pin.type === 'uint') {
              const tooBig = 1n << BigInt(pin.bitWidth)
              expect(() => mod.packInputs({ ...valid, [pin.name]: tooBig })).toThrow(/does not fit/)
              expect(() => mod.packInputs({ ...valid, [pin.name]: -1n })).toThrow(/cannot be negative/)
              expect(() => mod.packInputs({ ...valid, [pin.name]: 1.5 })).toThrow(/safe integer/)
              expect(() => mod.packInputs({ ...valid, [pin.name]: Number.NaN })).toThrow(/safe integer/)
            } else {
              expect(() => mod.packInputs({ ...valid, [pin.name]: 1 })).toThrow(/expected boolean/)
            }
          }
        }
        if (flat.nState > 0) {
          const badState = 1n << BigInt(flat.nState)
          const args = profile.inputs.length > 0 ? [badState, mod.unpackInputs(0n)] : [badState]
          await expect(mod.step(...args)).rejects.toThrow(/does not fit/)
        }
      }
    })
  }
})

describe.skipIf(process.env.PINOUT_OFFLINE)('JavaScript & TypeScript generator (live X Layer mainnet)', () => {
  for (const { key, flat, profile } of EXAMPLES) {
    it(`calls real X Layer mainnet via generated TS for ${key} and matches local evaluator`, async () => {
      const gen = generateJs(flat, profile)
      const mod = await importCode(gen.typescript, 'ts')
      const inMask = maskOf(profile.inputs)
      const outMask = maskOf(profile.outputs)
      const sample = vectors(flat, inMask, 4).slice(0, 3)

      for (const v of sample) {
        const expected = evaluate(flat, v.inputs, v.state)
        if (flat.nState > 0) {
          const res =
            profile.inputs.length > 0 ? await mod.step(v.state, mod.unpackInputs(v.inputs)) : await mod.step(v.state)
          expect(res.newState).toBe(expected.state)
          expect(mod.packOutputs(res.outputs)).toBe(expected.outputs & outMask)
        } else {
          const out = profile.inputs.length > 0 ? await mod.evaluate(mod.unpackInputs(v.inputs)) : await mod.evaluate()
          expect(mod.packOutputs(out)).toBe(expected.outputs & outMask)
        }
      }
    })
  }
})

describe('JavaScript & TypeScript generator (pin named __proto__)', () => {
  it('keeps a pin named __proto__ as a real field instead of the object prototype', async () => {
    const { flat, profile } = EXAMPLES.find((e) => e.key === 'adder16')!
    const proto = structuredClone(profile)
    proto.inputs[0]!.name = '__proto__'
    proto.outputs[0]!.name = '__proto__'
    const gen = generateJs(flat, proto)
    for (const [code, loader] of [[gen.typescript, 'ts'], [gen.javascript, 'js']] as const) {
      const mod = await importCode(code, loader)
      const inputs = Object.fromEntries([['__proto__', 1200n], ['b', 345n]])
      const packed = mod.packInputs(inputs)
      expect(packed).toBe(1200n | (345n << 16n))
      const out = mod.unpackOutputs(1545n)
      expect(Object.keys(out)).toEqual(['__proto__'])
      expect(Object.getPrototypeOf(out)).toBe(Object.prototype)
      expect(Object.getOwnPropertyDescriptor(out, '__proto__')?.value).toBe(1545n)
      expect(mod.packOutputs(out)).toBe(1545n)
    }
  })
})
