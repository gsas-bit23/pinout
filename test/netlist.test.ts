import { describe, expect, it } from 'vitest'
import { decodeNetlist, evaluate, flatten, packBits, refKey, unpackBits, type RefMap } from '../src/core/netlist.ts'
import spec from './fixtures/tap-02-vectors.json'

const refsFrom = (list: any[]): RefMap =>
  new Map(list.map((r) => [refKey(r.cpu, r.id), decodeNetlist(r.netlist, r.nIn, r.nOut)]))
const load = (v: any) => flatten(decodeNetlist(v.netlist, v.nIn, v.nOut), refsFrom(v.refs))

describe('TAP-02 official vectors', () => {
  for (const v of spec.valid as any[])
    it(`evaluates ${v.name}`, () => {
      const c = load(v)
      expect(c.nState).toBe(v.nState)
      const rows = [...(v.truthTable ?? []), ...(v.beats ?? [])]
      expect(rows.length).toBeGreaterThan(0)
      for (const row of rows) {
        const r = evaluate(c, unpackBits(row.inputs, v.nIn), unpackBits(row.state ?? '', v.nState))
        expect(packBits(r.outputs, v.nOut)).toBe(`0x${row.outputs}`)
        if (row.newState !== undefined) expect(packBits(r.state, v.nState)).toBe(`0x${row.newState}`)
      }
    })
  for (const v of spec.illFormed as any[])
    it(`rejects ${v.name}`, () => {
      expect(() => load(v)).toThrow()
    })
})

describe('bit packing', () => {
  it('puts pin 0 in the lowest bit of the first byte', () => {
    expect(packBits(0b1011n, 4)).toBe('0x0b') // the example in TAPs issue #44
    expect(packBits(0x1234n, 16)).toBe('0x3412')
    expect(packBits(1n << 8n, 9)).toBe('0x0001')
  })
  it('reads short, long and padded byte strings like the contracts do', () => {
    expect(unpackBits('0x', 4)).toBe(0n)
    expect(unpackBits('0xfb', 4)).toBe(0b1011n)
    expect(unpackBits('0x0bff', 4)).toBe(0b1011n)
  })
  it('refuses values that do not fit', () => {
    expect(() => packBits(16n, 4)).toThrow(RangeError)
  })
})
