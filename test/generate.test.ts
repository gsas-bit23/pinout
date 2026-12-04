import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { decodeNetlist, flatten } from '../src/core/netlist.ts'
import { callExample, generate } from '../src/core/generate.ts'
import { defaultProfile, parseProfile, validateProfile, type PinProfile } from '../src/core/profile.ts'

const rl = JSON.parse(readFileSync('examples/rate-limiter/netlist.json', 'utf8'))
const limiter = flatten(decodeNetlist(rl.netlist, rl.nIn, rl.nOut))
const pins = parseProfile(readFileSync('examples/rate-limiter/pins.json', 'utf8'))
const nand = flatten(decodeNetlist('0x00000002000003', 2, 1))
const at = { chainId: 196, processor: '0x10Af08Dc3A03076D6E58054392c357bA22873C24', circuitId: '5' }

describe('generator', () => {
  it('matches the snapshot for a stateless circuit', () => {
    const g = generate(nand, defaultProfile('Nand', at, nand))
    expect(g.library).toMatchSnapshot()
    expect(g.test).toMatchSnapshot()
  })
  it('reproduces the committed rate limiter example', () => {
    const g = generate(limiter, pins)
    expect(g.library).toBe(readFileSync('examples/rate-limiter/RateLimiterPinout.sol', 'utf8'))
    expect(g.test).toBe(readFileSync('examples/rate-limiter/RateLimiterPinout.t.sol', 'utf8'))
  })
  it('keeps live mode but drops compiled mode above the gate cap', () => {
    const big = flatten(decodeNetlist('0x' + '00000002000003'.repeat(1001), 2, 1))
    const g = generate(big, defaultProfile('Big', at, big))
    expect(g.compiledUnavailable).toMatch(/limited to 1000 gates/)
    expect(g.library).toContain('function eval(')
    expect(g.library).not.toContain('evalCompiled')
  })
  it('explains the pin limit', () => {
    const wide = flatten(decodeNetlist('0x00000002000003', 300, 1))
    expect(() => generate(wide, defaultProfile('Wide', at, wide))).toThrow('up to 256 inputs')
  })
  it('writes a call a reader can paste', () => {
    expect(callExample(nand, defaultProfile('Nand', at, nand))).toBe(
      'NandPinout.Outputs memory o = NandPinout.eval(NandPinout.Inputs({in0: true, in1: true}));',
    )
  })
})

describe('pin profiles', () => {
  const base = (): PinProfile => defaultProfile('Nand', at, nand)
  const messages = (p: PinProfile) => validateProfile(p, nand).map((i) => i.message).join(' | ')

  it('accepts its own defaults', () => expect(messages(base())).toBe(''))
  it('rejects overlaps, out-of-range bits, duplicates and reserved words', () => {
    const p = base()
    p.inputs = [
      { name: 'a', bitOffset: 0, bitWidth: 2, type: 'uint' },
      { name: 'a', bitOffset: 1, bitWidth: 1, type: 'boolean' },
      { name: 'mapping', bitOffset: 2, bitWidth: 1, type: 'boolean' },
    ]
    expect(messages(p)).toMatch(/name is used twice.*overlaps a at bit 1.*reserved Solidity word.*past the last bit/)
  })
  it('never lets a profile inject code', () => {
    const p = base()
    p.name = 'X { } contract Evil'
    p.outputs[0]!.name = 'a; selfdestruct(x)'
    expect(validateProfile(p, nand)).toHaveLength(2)
    expect(() => generate(nand, p)).toThrow()
  })
  it('reads the nested shape from issue #44 and the flat shape', () => {
    const inputs = [{ name: 'citizenValid', port: 'I0', bitOffset: 0, bitWidth: 1, type: 'boolean' }]
    const nested = parseProfile(JSON.stringify({ circuit: at, inputs, outputs: [] }))
    const flat = parseProfile(JSON.stringify({ ...at, inputs, outputs: [] }))
    expect(nested).toEqual(flat)
    expect(nested.inputs[0]).toEqual({ name: 'citizenValid', bitOffset: 0, bitWidth: 1, type: 'boolean' })
  })
  it('refuses other chains, bad addresses and unknown types', () => {
    expect(() => parseProfile('nope')).toThrow('not valid JSON')
    expect(() => parseProfile(JSON.stringify({ circuit: { ...at, chainId: 56 } }))).toThrow('another chain')
    expect(() => parseProfile(JSON.stringify({ circuit: { ...at, processor: '12' } }))).toThrow('0x address')
    expect(() => parseProfile(JSON.stringify({ circuit: at, inputs: [{ name: 'a', type: 'string' }] }))).toThrow('not supported')
  })
})
