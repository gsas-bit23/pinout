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
import { REACTIVE_MODELS, reactiveModel, reactiveView, sevenSegFrame } from '../web/play/reactive.ts'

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
const stageMode = () => document.querySelector('[data-play-stage]')?.getAttribute('data-play-stage')

describe('real-time 3D WebGL stage state & GLB assets for /play/', () => {
  it('ships all 5 meshopt-compressed GLB models under 300 KB total', () => {
    const ids = Object.keys(PLAY_CIRCUITS) as PlayCircuitId[]
    expect(ids).toHaveLength(5)
    let total = 0
    for (const id of ids) {
      const url = reactiveModel(id)
      expect(url).toBe(REACTIVE_MODELS[id])
      expect(url).toBe(`/models/play/${id}.glb`)
      const p = `public${url}`
      expect(existsSync(p), p).toBe(true)
      const size = statSync(p).size
      expect(size).toBeGreaterThan(1_000)
      total += size
    }
    expect(total).toBeLessThan(300_000)
  })

  it('maps real seven-segment outputs and active switches for every input 0..15', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 16; i++) {
      const out = evaluate(FLAT.sevenseg.flat, BigInt(i)).outputs
      const f = sevenSegFrame(out)
      expect(f).toBe(String(Math.min(i, 9)))
      const v = reactiveView('sevenseg', BigInt(i), out, 0n, 0)
      expect(v.model).toBe('/models/play/sevenseg.glb')
      expect(v.digit).toBe(f)
      expect(v.key).toBe(`sevenseg-${f}`)
      expect(v.inputsA).toEqual([Boolean(i & 1), Boolean(i & 2), Boolean(i & 4), Boolean(i & 8)])
      for (let seg = 0; seg < 7; seg++) {
        expect(v.outputBits[seg]).toBe(((out >> BigInt(seg)) & 1n) === 1n)
      }
      seen.add(v.key)
    }
    expect(seen.size).toBe(10)
    expect(sevenSegFrame(null)).toBe('blank')
    expect(reactiveView('sevenseg', 0n, null, 0n, 0).key).toBe('sevenseg-blank')
  })

  it('maps real adder and multiplier inputs, output bits, and intensity tiers', () => {
    for (const [id, bShift, outBitCount] of [
      ['adder', 16, 5],
      ['multiplier', 8, 16],
    ] as const) {
      const keys = new Set<string>()
      for (let a = 0; a < 16; a++) {
        for (let b = 0; b < 16; b++) {
          const input = BigInt(a) | (BigInt(b) << BigInt(bShift))
          const out = evaluate(FLAT[id].flat, input).outputs
          const v = reactiveView(id, input, out, 0n, 0)
          expect(v.model).toBe(`/models/play/${id}.glb`)
          expect(v.outputBits).toHaveLength(outBitCount)
          for (let k = 0; k < 4; k++) {
            expect(v.inputsA[k]).toBe(Boolean((a >> k) & 1))
            expect(v.inputsB[k]).toBe(Boolean((b >> k) & 1))
          }
          for (let bitIdx = 0; bitIdx < outBitCount; bitIdx++) {
            expect(v.outputBits[bitIdx]).toBe(((out >> BigInt(bitIdx)) & 1n) === 1n)
          }
          expect(v.outputLevel > 0).toBe(out > 0n)
          keys.add(v.key)
        }
      }
      // every distinct pair of 4-bit inputs gives a distinct key
      expect(keys.size).toBeGreaterThan(200)
    }
  })

  it('maps real limiter memory slots, gate state, knock and fresh-start switches', () => {
    const lim = FLAT.limiter.flat
    let s = 0n
    const keys: string[] = []
    const allowedSeq: Array<boolean | null | undefined> = []
    const closedSeq: Array<boolean | undefined> = []
    for (let b = 1; b <= 4; b++) {
      const r = evaluate(lim, 1n, s)
      s = r.state
      const v = reactiveView('limiter', 1n, r.outputs, s, b)
      keys.push(v.key)
      allowedSeq.push(v.allowed)
      closedSeq.push(v.gateClosed)
    }
    expect(keys).toEqual(['limiter-m1-k1-r0', 'limiter-m2-k1-r0', 'limiter-m3-k1-r0', 'limiter-m3-k1-r0'])
    expect(allowedSeq).toEqual([true, true, true, false])
    expect(closedSeq).toEqual([false, false, true, true])
    expect(reactiveView('limiter', 0n, null, 0n, 0).key).toBe('limiter-m0-k0-r0')
    expect(reactiveView('limiter', 2n, null, 0n, 0).key).toBe('limiter-m0-k0-r1')
    expect(reactiveView('limiter', 3n, null, 2n, 1).key).toBe('limiter-m2-k1-r1')
  })

  it('maps real counter memory slots and blink output', () => {
    const cnt = FLAT.counter.flat
    let s = 0n
    const views = [reactiveView('counter', 0n, null, s, 0)]
    for (let b = 1; b <= 4; b++) {
      const r = evaluate(cnt, 0n, s)
      s = r.state
      views.push(reactiveView('counter', 0n, r.outputs, s, b))
    }
    expect(views.map((v) => v.key)).toEqual(['counter-s0-b0', 'counter-s1-b1', 'counter-s2-b0', 'counter-s0-b0', 'counter-s1-b1'])
    expect(views.map((v) => v.blinking)).toEqual([false, true, false, false, true])
    expect(views.map((v) => v.memorySlots)).toEqual([0, 1, 2, 0, 1])
  })

  it('updates data-play-frame on every switch flip and falls back cleanly in jsdom (no WebGL)', async () => {
    const user = userEvent.setup()
    render(<PlayApp load={mockLoad} />)
    await screen.findByRole('button', { name: /\+1/ })

    // jsdom has no WebGLRenderingContext -> clean poster/video fallback without errors
    expect(stageMode()).toBe('fallback')
    const poster = document.querySelector<HTMLImageElement>('.play-chip-media .play-3d-poster')
    expect(poster?.getAttribute('src')).toBe('/media/ex-sevenseg-poster.webp')

    const seen = [frame()]
    expect(seen[0]).toBe('sevenseg-0')
    for (const name of [/\+1/, /\+2/, /\+4/]) {
      await user.click(screen.getByRole('button', { name }))
      seen.push(frame())
    }
    expect(seen).toEqual(['sevenseg-0', 'sevenseg-1', 'sevenseg-3', 'sevenseg-7'])
  })

  it('updates data-play-frame and poster when switching to Adding Chip in free play', async () => {
    const user = userEvent.setup()
    render(<PlayApp load={mockLoad} />)
    await screen.findByRole('button', { name: /\+1/ })
    await user.click(screen.getByRole('button', { name: 'Free play' }))
    await user.click(screen.getByRole('button', { name: 'Adding Chip' }))
    await screen.findByText('Side A')

    expect(stageMode()).toBe('fallback')
    expect(document.querySelector<HTMLImageElement>('.play-chip-media .play-3d-poster')?.getAttribute('src')).toBe('/media/ex-adder-poster.webp')
    expect(frame()).toBe('adder-idle')

    const a = screen.getAllByRole('button', { name: /\+1/ })
    await user.click(a[0]!)
    const k1 = frame()
    await user.click(a[1]!)
    const k2 = frame()
    expect(k1).toBe('adder-a0.out1')
    expect(k2).toBe('adder-a0.b0.out1')
    expect(new Set(['adder-idle', k1, k2]).size).toBe(3)
  })
})
