// @vitest-environment jsdom
import { existsSync, statSync } from 'node:fs'
import { cleanup, render, screen } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import savedNetlists from '../data/netlists.json'
import extraNetlists from './fixtures/extra-netlists.json'
import { decodeNetlist, evaluate, flatten, refKey, type FlatCircuit, type RefMap } from '../src/core/index.ts'
import { setLang } from '../web/i18n.ts'
import { PlayApp } from '../web/play/PlayApp.tsx'
import { PLAY_CIRCUITS, type PlayCircuitId } from '../web/play/puzzles.ts'
import { reactiveFrames, reactiveView, sevenSegFrame } from '../web/play/reactive.ts'

const mod3Refs: RefMap = new Map()
for (const r of extraNetlists.mod3.refs) mod3Refs.set(refKey(r.cpu, BigInt(r.id)), decodeNetlist(r.netlist, r.nIn, r.nOut))
const FLAT: Record<PlayCircuitId, { address: `0x${string}`; circuitId: bigint; netlist: `0x${string}`; flat: FlatCircuit }> = {
  sevenseg: { address: '0xCa6Fa40e0b548aBa9132F3f5050eE4C4c5eB7340', circuitId: 5n, netlist: savedNetlists.segment.netlist as `0x${string}`, flat: flatten(decodeNetlist(savedNetlists.segment.netlist, savedNetlists.segment.nIn, savedNetlists.segment.nOut)) },
  adder: { address: '0xCa6Fa40e0b548aBa9132F3f5050eE4C4c5eB7340', circuitId: 13n, netlist: savedNetlists.adder.netlist as `0x${string}`, flat: flatten(decodeNetlist(savedNetlists.adder.netlist, savedNetlists.adder.nIn, savedNetlists.adder.nOut)) },
  multiplier: { address: '0xCa6Fa40e0b548aBa9132F3f5050eE4C4c5eB7340', circuitId: 12n, netlist: extraNetlists.multiplier.netlist as `0x${string}`, flat: flatten(decodeNetlist(extraNetlists.multiplier.netlist, extraNetlists.multiplier.nIn, extraNetlists.multiplier.nOut)) },
  limiter: { address: '0x60918C204F3c94630D3D793738Fc36293c8405D6', circuitId: 1023n, netlist: savedNetlists.limiter.netlist as `0x${string}`, flat: flatten(decodeNetlist(savedNetlists.limiter.netlist, savedNetlists.limiter.nIn, savedNetlists.limiter.nOut)) },
  counter: { address: '0x839bdD6fa7A66416A609A735e11DE5411B98574e', circuitId: 4n, netlist: extraNetlists.mod3.netlist as `0x${string}`, flat: flatten(decodeNetlist(extraNetlists.mod3.netlist, extraNetlists.mod3.nIn, extraNetlists.mod3.nOut), mod3Refs) },
}
const mockLoad = vi.fn(async (processor: string, circuitId: string) => {
  const entry = Object.entries(PLAY_CIRCUITS).find(([, m]) => m.processor === processor && m.circuitId === circuitId)!
  const r = FLAT[entry[0] as PlayCircuitId]
  return { processor: r.address, circuitId: r.circuitId, netlist: r.netlist, circuit: decodeNetlist(r.netlist, r.flat.nIn, r.flat.nOut), flat: r.flat }
})

beforeEach(() => {
  localStorage.clear()
  setLang('en')
})
afterEach(() => cleanup())

const frame = () => document.querySelector('[data-play-frame]')?.getAttribute('data-play-frame')

describe('reactive 3D frames for /play/', () => {
  it('ships every referenced WebP frame, and keeps them small', () => {
    let total = 0
    for (const id of Object.keys(PLAY_CIRCUITS) as PlayCircuitId[]) {
      for (const src of reactiveFrames(id)) {
        const p = `public${src}`
        expect(existsSync(p), p).toBe(true)
        total += statSync(p).size
      }
    }
    expect(total).toBeLessThan(800_000)
  })

  it('shows the digit the real seven-segment circuit draws, for every input 0..15', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 16; i++) {
      const out = evaluate(FLAT.sevenseg.flat, BigInt(i)).outputs
      const f = sevenSegFrame(out)
      expect(f).toBe(String(Math.min(i, 9)))
      seen.add(reactiveView('sevenseg', BigInt(i), out, 0n, 0).base)
    }
    expect(seen.size).toBe(10)
    expect(sevenSegFrame(null)).toBe('blank')
  })

  it('lights one input line per switch on the adder and multiplier, and output glow from the real answer', () => {
    for (const [id, bShift] of [['adder', 16], ['multiplier', 8]] as const) {
      const keys = new Set<string>()
      for (let a = 0; a < 16; a++) {
        for (let b = 0; b < 16; b++) {
          const input = BigInt(a) | (BigInt(b) << BigInt(bShift))
          const out = evaluate(FLAT[id].flat, input).outputs
          const v = reactiveView(id, input, out, 0n, 0)
          const litInputs = v.overlays.filter((s) => !s.includes('-out'))
          const bits = a.toString(2).split('1').length - 1 + (b.toString(2).split('1').length - 1)
          expect(litInputs.length).toBe(bits)
          expect(v.overlays.some((s) => s.includes('-out'))).toBe(out > 0n)
          keys.add(v.key)
        }
      }
      // every distinct pair of 4-bit inputs gives a distinct picture
      expect(keys.size).toBeGreaterThan(200)
    }
  })

  it('follows the real limiter memory, knock and fresh-start switches', () => {
    const lim = FLAT.limiter.flat
    let s = 0n
    const keys: string[] = []
    for (let b = 1; b <= 4; b++) {
      const r = evaluate(lim, 1n, s)
      s = r.state
      keys.push(reactiveView('limiter', 1n, r.outputs, s, b).key)
    }
    expect(keys).toEqual(['limiter-m1-k1-r0', 'limiter-m2-k1-r0', 'limiter-m3-k1-r0', 'limiter-m3-k1-r0'])
    expect(reactiveView('limiter', 0n, null, 0n, 0).key).toBe('limiter-m0-k0-r0')
    expect(reactiveView('limiter', 2n, null, 0n, 0).key).toBe('limiter-m0-k0-r1')
    expect(reactiveView('limiter', 3n, null, 2n, 1).key).toBe('limiter-m2-k1-r1')
  })

  it('follows the real counter memory and blink output', () => {
    const cnt = FLAT.counter.flat
    let s = 0n
    const keys = [reactiveView('counter', 0n, null, s, 0).key]
    for (let b = 1; b <= 4; b++) {
      const r = evaluate(cnt, 0n, s)
      s = r.state
      keys.push(reactiveView('counter', 0n, r.outputs, s, b).key)
    }
    expect(keys).toEqual(['counter-s0-b0', 'counter-s1-b1', 'counter-s2-b0', 'counter-s0-b0', 'counter-s1-b1'])
  })

  it('changes the 3D panel on every seven-segment switch press', async () => {
    const user = userEvent.setup()
    render(<PlayApp load={mockLoad} />)
    await screen.findByRole('button', { name: /\+1/ })
    const seen = [frame()]
    expect(seen[0]).toBe('sevenseg-0')
    for (const name of [/\+1/, /\+2/, /\+4/]) {
      await user.click(screen.getByRole('button', { name }))
      seen.push(frame())
    }
    expect(seen).toEqual(['sevenseg-0', 'sevenseg-1', 'sevenseg-3', 'sevenseg-7'])
    expect(document.querySelector('.play-chip-media video')).toBeNull()
  })

  it('changes the 3D panel when adder switches change, in free play', async () => {
    const user = userEvent.setup()
    render(<PlayApp load={mockLoad} />)
    await screen.findByRole('button', { name: /\+1/ })
    await user.click(screen.getByRole('button', { name: 'Free play' }))
    await user.click(screen.getByRole('button', { name: 'Adding Chip' }))
    await screen.findByText('Side A')
    expect(frame()).toBe('adder-idle')
    const a = screen.getAllByRole('button', { name: /\+1/ })
    await user.click(a[0]!)
    const k1 = frame()
    await user.click(a[1]!)
    const k2 = frame()
    expect(k1).toBe('adder-a0.out1')
    expect(k2).toContain('b0')
    expect(new Set(['adder-idle', k1, k2]).size).toBe(3)
    const lit = [...document.querySelectorAll('.play-frame-lit')].map((i) => i.getAttribute('src'))
    expect(lit).toContain('/media/play/adder-a0.webp')
    expect(lit).toContain('/media/play/adder-b0.webp')
  })
})
