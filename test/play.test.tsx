// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import savedNetlists from '../data/netlists.json'
import extraNetlists from './fixtures/extra-netlists.json'
import { decodeNetlist, evaluate, flatten, refKey, type FlatCircuit, type Hex, type RefMap } from '../src/core/index.ts'
import { setLang } from '../web/i18n.ts'
import { PlayApp } from '../web/play/PlayApp.tsx'
import { PLAY_CIRCUITS, PUZZLE_LEVELS, type PlayCircuitId } from '../web/play/puzzles.ts'

function buildRealFlats(): Record<PlayCircuitId, { address: `0x${string}`; circuitId: bigint; netlist: Hex; flat: FlatCircuit }> {
  const mod3Refs: RefMap = new Map()
  for (const r of extraNetlists.mod3.refs) {
    mod3Refs.set(refKey(r.cpu, BigInt(r.id)), decodeNetlist(r.netlist, r.nIn, r.nOut))
  }
  return {
    sevenseg: {
      address: '0xCa6Fa40e0b548aBa9132F3f5050eE4C4c5eB7340',
      circuitId: 5n,
      netlist: savedNetlists.segment.netlist as Hex,
      flat: flatten(decodeNetlist(savedNetlists.segment.netlist, savedNetlists.segment.nIn, savedNetlists.segment.nOut)),
    },
    adder: {
      address: '0xCa6Fa40e0b548aBa9132F3f5050eE4C4c5eB7340',
      circuitId: 13n,
      netlist: savedNetlists.adder.netlist as Hex,
      flat: flatten(decodeNetlist(savedNetlists.adder.netlist, savedNetlists.adder.nIn, savedNetlists.adder.nOut)),
    },
    multiplier: {
      address: '0xCa6Fa40e0b548aBa9132F3f5050eE4C4c5eB7340',
      circuitId: 12n,
      netlist: extraNetlists.multiplier.netlist as Hex,
      flat: flatten(decodeNetlist(extraNetlists.multiplier.netlist, extraNetlists.multiplier.nIn, extraNetlists.multiplier.nOut)),
    },
    limiter: {
      address: '0x60918C204F3c94630D3D793738Fc36293c8405D6',
      circuitId: 1023n,
      netlist: savedNetlists.limiter.netlist as Hex,
      flat: flatten(decodeNetlist(savedNetlists.limiter.netlist, savedNetlists.limiter.nIn, savedNetlists.limiter.nOut)),
    },
    counter: {
      address: '0x839bdD6fa7A66416A609A735e11DE5411B98574e',
      circuitId: 4n,
      netlist: extraNetlists.mod3.netlist as Hex,
      flat: flatten(decodeNetlist(extraNetlists.mod3.netlist, extraNetlists.mod3.nIn, extraNetlists.mod3.nOut), mod3Refs),
    },
  }
}

const REAL = buildRealFlats()

const mockLoad = vi.fn(async (processor: string, circuitId: string) => {
  const entry = Object.entries(PLAY_CIRCUITS).find(([, m]) => m.processor === processor && m.circuitId === circuitId)
  if (!entry) throw new Error(`Unknown circuit ${processor}#${circuitId}`)
  const r = REAL[entry[0] as PlayCircuitId]
  return {
    processor: r.address,
    circuitId: r.circuitId,
    netlist: r.netlist,
    circuit: decodeNetlist(r.netlist, r.flat.nIn, r.flat.nOut),
    flat: r.flat,
  }
})

beforeEach(() => {
  localStorage.clear()
  setLang('en')
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  setLang('en')
})

describe('Play puzzles: real-circuit solvability & wrong-answer rejection', () => {
  it('proves every puzzle level is solvable on its real netlist and rejects wrong answers', () => {
    for (const lvl of PUZZLE_LEVELS) {
      const flat = REAL[lvl.circuit].flat
      const meta = PLAY_CIRCUITS[lvl.circuit]

      if (!meta.stateful) {
        const bitPositions = lvl.switches.map((s) => s.bit)
        const totalCombos = 1 << bitPositions.length
        const solutions: bigint[] = []
        const rejections: bigint[] = []

        for (let mask = 0; mask < totalCombos; mask++) {
          let word = 0n
          for (let i = 0; i < bitPositions.length; i++) {
            if ((mask >> i) & 1) word |= 1n << BigInt(bitPositions[i]!)
          }
          const out = evaluate(flat, word).outputs
          const ok = lvl.isSolved({
            flat,
            inputWord: word,
            outputWord: out,
            stateWord: 0n,
            beat: 0,
            lastStepInput: null,
          })
          if (ok) solutions.push(word)
          else rejections.push(word)
        }

        expect(solutions.length, `Level ${lvl.id} must have >= 1 real solution`).toBeGreaterThan(0)
        expect(rejections.length, `Level ${lvl.id} must reject wrong inputs`).toBeGreaterThan(0)

        if (lvl.id === 'seg-7') expect(solutions).toEqual([7n])
        if (lvl.id === 'seg-5') expect(solutions).toEqual([5n])
        if (lvl.id === 'adder-10') {
          expect(solutions).toContain(2n | (8n << 16n))
          expect(rejections).toContain(10n) // b = 0 rejected
          expect(rejections).toContain(10n << 16n) // a = 0 rejected
        }
        if (lvl.id === 'mul-12') {
          expect(solutions).toContain(3n | (4n << 8n))
          expect(solutions).toContain(2n | (6n << 8n))
          expect(rejections).toContain(1n | (12n << 8n)) // a = 1 rejected
        }
      } else if (lvl.id === 'limiter-no') {
        // Knock (call=1, newWindow=0) 4 times from state 0
        let state = 0n
        const solvedAtBeat: number[] = []
        for (let b = 1; b <= 5; b++) {
          const r = evaluate(flat, 1n, state)
          state = r.state
          if (lvl.isSolved({ flat, inputWord: 1n, outputWord: r.outputs, stateWord: state, beat: b, lastStepInput: 1n })) {
            solvedAtBeat.push(b)
          }
        }
        expect(solvedAtBeat).toContain(4)
        expect(solvedAtBeat).not.toContain(1)
        expect(solvedAtBeat).not.toContain(2)
        expect(solvedAtBeat).not.toContain(3)

        // Not knocking (call=0) outputs allow=0 immediately, and MUST be rejected
        const idle = evaluate(flat, 0n, 0n)
        expect(lvl.isSolved({ flat, inputWord: 0n, outputWord: idle.outputs, stateWord: idle.state, beat: 1, lastStepInput: 0n })).toBe(false)
      } else if (lvl.id === 'counter-blink') {
        let state = 0n
        const solvedAtBeat: number[] = []
        for (let b = 1; b <= 6; b++) {
          const r = evaluate(flat, 0n, state)
          state = r.state
          if (lvl.isSolved({ flat, inputWord: 0n, outputWord: r.outputs, stateWord: state, beat: b, lastStepInput: 0n })) {
            solvedAtBeat.push(b)
          }
        }
        expect(solvedAtBeat).toEqual([4])
      }
    }
  })
})

describe('PlayApp (/play/) UI, keyboard, stateful memory, i18n, and accessibility', () => {
  it('flips switches to solve Level 1, rejects wrong answers, and supports keyboard arrows', async () => {
    const user = userEvent.setup()
    render(<PlayApp load={mockLoad} />)

    const sw1 = await screen.findByRole('button', { name: /\+1/ })
    const sw2 = screen.getByRole('button', { name: /\+2/ })
    const sw4 = screen.getByRole('button', { name: /\+4/ })

    // Keyboard arrow navigation
    sw1.focus()
    await user.keyboard('{ArrowRight}')
    expect(document.activeElement).toBe(sw2)

    // Wrong answer first (+1 -> digit 1)
    await user.click(sw1)
    await user.click(screen.getByRole('button', { name: 'Check my answer' }))
    expect(screen.getByRole('status').textContent).toContain('Not quite yet')

    // Complete 7 (+1, +2, +4)
    await user.click(sw2)
    await user.click(sw4)
    expect(document.querySelector('[data-seg="a"]')?.getAttribute('data-on')).toBe('1')
    expect(document.querySelector('[data-seg="b"]')?.getAttribute('data-on')).toBe('1')
    expect(document.querySelector('[data-seg="c"]')?.getAttribute('data-on')).toBe('1')
    expect(document.querySelector('[data-seg="d"]')?.getAttribute('data-on')).toBe('0')

    await user.click(screen.getByRole('button', { name: 'Check my answer' }))
    expect(screen.getByText(/Spot on/)).toBeTruthy()
    expect(screen.getByText('1 of 6 solved')).toBeTruthy()

    const { violations } = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
    })
    expect(violations).toEqual([])
  })

  it('plays stateful Level 5 (Rate limiter) and shows memory filling up until NO', async () => {
    const user = userEvent.setup()
    render(<PlayApp load={mockLoad} />)

    await screen.findByRole('button', { name: /\+1/ })
    await user.click(screen.getByRole('button', { name: 'Level 5' }))

    const stepBtn = await screen.findByRole('button', { name: 'Send pulse' })
    expect(screen.getByText('It remembers!')).toBeTruthy()

    for (let i = 0; i < 3; i++) {
      await user.click(stepBtn)
      expect(screen.getByText('YES · Allowed')).toBeTruthy()
    }
    await user.click(stepBtn)
    expect(screen.getByText('NO · Blocked')).toBeTruthy()
    expect(screen.getByText(/Blocked!/)).toBeTruthy()
  })

  it('switches to Free play and Chinese cleanly', async () => {
    const user = userEvent.setup()
    setLang('zh')
    render(<PlayApp load={mockLoad} />)

    expect(await screen.findByText('拨动开关，看真实芯片如何思考。')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '自由探索' }))
    await user.click(screen.getByRole('button', { name: '加法芯片' }))
    expect(await screen.findByText('A 组')).toBeTruthy()
  })
})
