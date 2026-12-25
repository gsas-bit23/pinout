import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import netlists from '../data/netlists.json'
import { evalOnChain, loadCircuit, makeClient } from '../src/core/chain.ts'
import { decodeNetlist, flatten } from '../src/core/netlist.ts'
import { parseProfile } from '../src/core/profile.ts'
import { compareOnChainOutput, defaultTryInputs, runOnce, validateAndEncodeInputs } from '../web/app/tryit.ts'

const adderProfile = parseProfile(readFileSync('examples/adder16/pins.json', 'utf8'))
const adderCircuit = flatten(decodeNetlist(netlists.adder.netlist, netlists.adder.nIn, netlists.adder.nOut))

const limiterProfile = parseProfile(readFileSync('examples/rate-limiter-live/pins.json', 'utf8'))
const limiterCircuit = flatten(decodeNetlist(netlists.limiter.netlist, netlists.limiter.nIn, netlists.limiter.nOut))

const mod3Profile = parseProfile(readFileSync('examples/mod3-counter/pins.json', 'utf8'))
const multiplierProfile = parseProfile(readFileSync('examples/multiplier8/pins.json', 'utf8'))
const sevenProfile = parseProfile(readFileSync('examples/seven-segment/pins.json', 'utf8'))

describe('Try it pure evaluator & packing', () => {
  it('encodes Adder16 1200 + 345 = 1545 with exact TAP-02 bytes', () => {
    const defaults = defaultTryInputs(adderProfile)
    expect(defaults).toEqual({ a: '1200', b: '345' })

    const res = runOnce(adderCircuit, adderProfile, defaults)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.inputHex).toBe('0xb0045901')
    expect(res.outputHex).toBe('0x090600')
    expect(res.outputs).toEqual([
      { name: 'sum', type: 'uint', bitOffset: 0, bitWidth: 17, value: 1545n, display: '1545' },
    ])
    expect(compareOnChainOutput('0x090600', adderCircuit.nOut, res.outputWord).matches).toBe(true)
    expect(compareOnChainOutput('0x080600', adderCircuit.nOut, res.outputWord).matches).toBe(false)
  })

  it('provides friendly preset defaults for examples', () => {
    expect(defaultTryInputs(multiplierProfile)).toEqual({ a: '12', b: '11' })
    expect(defaultTryInputs(sevenProfile)).toEqual({ digit: '3' })
    expect(defaultTryInputs(limiterProfile)).toEqual({ call: true, newWindow: false })
    expect(defaultTryInputs(mod3Profile)).toEqual({})
  })

  it('steps rate limiter 222#1023 through 3 allowed calls, denies 4th, and resets on newWindow', () => {
    let state = 0n
    const allows: boolean[] = []
    const usedAfter: bigint[] = []

    for (let i = 0; i < 4; i++) {
      const res = runOnce(limiterCircuit, limiterProfile, { call: true, newWindow: false }, state)
      expect(res.ok).toBe(true)
      if (!res.ok) return
      allows.push(res.outputs.find((o) => o.name === 'allow')!.value as boolean)
      usedAfter.push(res.nextState.find((s) => s.name === 'used')!.value as bigint)
      state = res.nextStateWord
    }
    expect(allows).toEqual([true, true, true, false])
    expect(usedAfter).toEqual([1n, 2n, 3n, 3n])

    // newWindow resets the window so the next call is allowed again
    const resetBeat = runOnce(limiterCircuit, limiterProfile, { call: true, newWindow: true }, state)
    expect(resetBeat.ok).toBe(true)
    if (!resetBeat.ok) return
    expect(resetBeat.outputs.find((o) => o.name === 'allow')!.value).toBe(true)
    expect(resetBeat.nextState.find((s) => s.name === 'used')!.value).toBe(1n)

    // Resetting state back to 0 starts a fresh sequence
    const afterReset = runOnce(limiterCircuit, limiterProfile, { call: true, newWindow: false }, 0n)
    expect(afterReset.ok).toBe(true)
    if (!afterReset.ok) return
    expect(afterReset.outputs.find((o) => o.name === 'allow')!.value).toBe(true)
    expect(afterReset.nextState.find((s) => s.name === 'used')!.value).toBe(1n)
  })

  it('rejects out-of-range, negative, empty, and non-integer values without truncating', () => {
    const tooBig = validateAndEncodeInputs(adderProfile.inputs, adderCircuit.nIn, { a: '70000', b: '1' })
    expect(tooBig.ok).toBe(false)
    if (!tooBig.ok) expect(tooBig.errors.a).toEqual({ code: 'too_large', max: 65535n, bitWidth: 16 })

    const neg = validateAndEncodeInputs(adderProfile.inputs, adderCircuit.nIn, { a: '-1', b: '1' })
    expect(neg.ok).toBe(false)
    if (!neg.ok) expect(neg.errors.a?.code).toBe('negative')

    for (const bad of ['1.5', 'abc', '0x10', '1e3']) {
      const r = validateAndEncodeInputs(adderProfile.inputs, adderCircuit.nIn, { a: bad, b: '1' })
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.errors.a?.code).toBe('not_integer')
    }

    const empty = validateAndEncodeInputs(adderProfile.inputs, adderCircuit.nIn, { a: '', b: '1' })
    expect(empty.ok).toBe(false)
    if (!empty.ok) expect(empty.errors.a?.code).toBe('empty')
  })
})

describe.skipIf(process.env.PINOUT_OFFLINE)('Try it live X Layer checks', () => {
  const client = makeClient()

  it('steps counter with memory (processor 0 #4, uses REF) through its cycle', async () => {
    const live = await loadCircuit(client, '0', '4')
    expect(live.flat.counts.ref).toBe(1)
    expect(live.flat.nIn).toBe(0)
    let state = 0n
    const states: bigint[] = []
    for (let i = 0; i < 4; i++) {
      const res = runOnce(live.flat, mod3Profile, {}, state)
      expect(res.ok).toBe(true)
      if (!res.ok) return
      expect(res.inputHex).toBe('0x')
      states.push(res.nextStateWord)
      state = res.nextStateWord
    }
    expect(states[0]).not.toBe(0n)
    // Mod-3 counter returns to 0 on beat 3, then repeats beat 1 on beat 4
    expect(states[3]).toBe(states[0])
  })

  it('verifies Adder16 1200 + 345 = 1545 against live X Layer eval', async () => {
    const live = await loadCircuit(client, '39', '13')
    const local = runOnce(live.flat, adderProfile, { a: '1200', b: '345' })
    expect(local.ok).toBe(true)
    if (!local.ok) return
    const onChainHex = await evalOnChain(client, live.processor, live.circuitId, local.inputHex)
    expect(compareOnChainOutput(onChainHex, live.flat.nOut, local.outputWord).matches).toBe(true)
  })
})
