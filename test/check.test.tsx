// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import rawCompareSet from '../data/compare-set.json'
import netlists from '../data/netlists.json'
import {
  compareAgainstSet,
  computeBehaviorFingerprint,
  decodeNetlist,
  expandCompareSet,
  flatten,
  MAX_PASTE_LEN,
  netlistHashOf,
  parseCheckPaste,
  runOnChainCheck,
  validateCheckFields,
  type CompareSet,
  type CompareSetFile,
  type DirectRefInfo,
  type Hex,
  type LiveCircuit,
} from '../src/core/index.ts'
import { CheckApp } from '../web/check/CheckApp.tsx'
import { setLang } from '../web/i18n.ts'

const PROC_A = '0xCa6Fa40e0b548aBa9132F3f5050eE4C4c5eB7340' as const
const PROC_B = '0x10Af08Dc3A03076D6E58054392c357bA22873C24' as const
const LIMITER_ADDR = '0x60918C204F3c94630D3D793738Fc36293c8405D6' as const
const HOLDER_ADDR = '0x983317279A43e19a9000950E1DB64ab1Ab4a959E' as const

// Two different-byte netlists that compute the exact same 2-input NAND(a, b) function:
// 1) Direct single NAND gate: out = NAND(2, 3)
const NAND_A: Hex = '0x00000002000003'
// 2) Double-inverted NAND: t0 = NAND(2, 3), t1 = NAND(4, 4), t2 = NAND(5, 5) -> same output as NAND(2, 3)
const NAND_B: Hex = '0x000000020000030000000400000400000005000005'
// Different 2-input function: AND(a, b) = NAND(NAND(2, 3), NAND(2, 3))
const AND_NET: Hex = '0x0000000200000300000004000004'

// Two different-byte 1-latch 1-input circuits with identical transition table:
// s' = NAND(in, s), out = s'
const STATE_A: Hex = '0x0100000400000002000003'
// Adds an unused gate before the latch D wire: same next state & output for all 4 (state, in) pairs
const STATE_B: Hex = '0x010000050000000000000000000002000003'

function makeCircuit(
  processor: `0x${string}`,
  circuitId: bigint,
  netlist: Hex,
  nIn: number,
  nOut: number,
  directRefs: DirectRefInfo[] = [],
): LiveCircuit {
  const circuit = decodeNetlist(netlist, nIn, nOut)
  return { processor, circuitId, netlist, circuit, flat: flatten(circuit), directRefs }
}

beforeEach(() => {
  localStorage.clear()
  setLang('en')
  history.replaceState(null, '', '/check/')
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  setLang('en')
})

describe('copy & same-function comparison', () => {
  const flatNandA = flatten(decodeNetlist(NAND_A, 2, 1))
  const flatNandB = flatten(decodeNetlist(NAND_B, 2, 1))
  const flatAnd = flatten(decodeNetlist(AND_NET, 2, 1))
  const flatStateA = flatten(decodeNetlist(STATE_A, 1, 1))
  const flatStateB = flatten(decodeNetlist(STATE_B, 1, 1))

  const miniSet: CompareSet = {
    chainId: 196,
    block: 79836841,
    entries: [
      {
        processor: '12',
        address: PROC_B,
        circuitId: '1',
        netlistHash: netlistHashOf(NAND_A),
        bytes: 7,
        nIn: 2,
        nOut: 1,
        nState: 0,
        behaviorHash: computeBehaviorFingerprint(flatNandA),
      },
      {
        processor: '12',
        address: PROC_B,
        circuitId: '2',
        netlistHash: netlistHashOf(NAND_B),
        bytes: 21,
        nIn: 2,
        nOut: 1,
        nState: 0,
        behaviorHash: computeBehaviorFingerprint(flatNandB),
      },
      {
        processor: '12',
        address: PROC_B,
        circuitId: '3',
        netlistHash: netlistHashOf(STATE_A),
        bytes: 11,
        nIn: 1,
        nOut: 1,
        nState: 1,
        behaviorHash: computeBehaviorFingerprint(flatStateA),
      },
    ],
  }

  it('detects exact byte-for-byte copy and excludes self', () => {
    // Checking 12 #1 itself: excludes 12 #1, finds 12 #2 as same-function different bytes
    const selfRep = compareAgainstSet(
      { processor: PROC_B, circuitId: 1n, netlist: NAND_A, flat: flatNandA },
      miniSet,
    )
    expect(selfRep.exactMatches).toEqual([])
    expect(selfRep.kind).toBe('same_function')
    expect(selfRep.sameFunctionMatches).toEqual([{ processor: '12', address: PROC_B, circuitId: '2' }])
    // the circuit itself is in the set, so it is not counted among the circuits compared
    expect(selfRep.comparedCount).toBe(2)
    expect(selfRep.block).toBe(79836841)

    // Checking a different circuit with identical bytes to 12 #1
    const copyRep = compareAgainstSet(
      { processor: PROC_A, circuitId: 99n, netlist: NAND_A, flat: flatNandA },
      miniSet,
    )
    expect(copyRep.kind).toBe('exact_copy')
    expect(copyRep.exactMatches).toEqual([{ processor: '12', address: PROC_B, circuitId: '1' }])
    expect(copyRep.sameFunctionMatches).toEqual([{ processor: '12', address: PROC_B, circuitId: '2' }])
  })

  it('detects same-function different-bytes for both combinational and stateful circuits', () => {
    expect(netlistHashOf(NAND_A)).not.toBe(netlistHashOf(NAND_B))
    expect(computeBehaviorFingerprint(flatNandA)).toBe(computeBehaviorFingerprint(flatNandB))
    expect(computeBehaviorFingerprint(flatNandA)).not.toBe(computeBehaviorFingerprint(flatAnd))

    expect(netlistHashOf(STATE_A)).not.toBe(netlistHashOf(STATE_B))
    expect(computeBehaviorFingerprint(flatStateA)).toBe(computeBehaviorFingerprint(flatStateB))

    const stateRep = compareAgainstSet(
      { processor: PROC_A, circuitId: 77n, netlist: STATE_B, flat: flatStateB },
      miniSet,
    )
    expect(stateRep.kind).toBe('same_function')
    expect(stateRep.sameFunctionMatches).toEqual([{ processor: '12', address: PROC_B, circuitId: '3' }])
  })

  it('reports no_match when no circuit in the set matches', () => {
    const rep = compareAgainstSet(
      { processor: PROC_A, circuitId: 50n, netlist: AND_NET, flat: flatAnd },
      miniSet,
    )
    expect(rep.kind).toBe('no_match')
    expect(rep.exactMatches).toEqual([])
    expect(rep.sameFunctionMatches).toEqual([])
    expect(rep.sameFunctionChecked).toBe(true)
  })

  it('reports not_done when nIn + nState > 16 and no exact byte match exists', () => {
    const adderFlat = flatten(decodeNetlist(netlists.adder.netlist as Hex, netlists.adder.nIn, netlists.adder.nOut))
    expect(computeBehaviorFingerprint(adderFlat)).toBeNull()
    const rep = compareAgainstSet(
      { processor: PROC_A, circuitId: 13n, netlist: netlists.adder.netlist as Hex, flat: adderFlat },
      miniSet,
    )
    expect(rep.kind).toBe('not_done')
    expect(rep.sameFunctionChecked).toBe(false)
    expect(rep.comparedCount).toBe(3)
    expect(rep.block).toBe(79836841)
  })

  it('ships a compact real comparison set under 20 KB with real exact and same-function matches', () => {
    const rawSize = readFileSync('data/compare-set.json').length
    expect(rawSize).toBeLessThan(20_000)

    const set = expandCompareSet(rawCompareSet as unknown as CompareSetFile)
    expect(set.chainId).toBe(196)
    expect(set.block).toBeGreaterThan(0)
    expect(set.entries.length).toBeGreaterThanOrEqual(30)

    // Real same-function different-bytes match on X Layer: proc 39 #12 matches proc 29 #4 and #5
    const mult = set.entries.find((e) => e.processor === '39' && e.circuitId === '12')!
    const p29_4 = set.entries.find((e) => e.processor === '29' && e.circuitId === '4')!
    expect(mult.netlistHash).not.toBe(p29_4.netlistHash)
    expect(mult.behaviorHash).toBe(p29_4.behaviorHash)

    // Real exact byte-for-byte copies on X Layer: proc 0 #4 matches #5..#15 and #59
    const p0_4 = set.entries.find((e) => e.processor === '0' && e.circuitId === '4')!
    const p0_5 = set.entries.find((e) => e.processor === '0' && e.circuitId === '5')!
    expect(p0_4.netlistHash).toBe(p0_5.netlistHash)
  })
})

describe('check input validation and paste parsing', () => {
  it('parses Pinout links (/c/, /app/, /check/) with and without n= pin names', () => {
    const nParam = 'v1~Adder16~a.0.16u-b.16.16u~sum.0.17u'
    const r1 = parseCheckPaste(`https://pinout-one.vercel.app/c/?p=39&c=13&n=${nParam}`)
    expect(r1).toMatchObject({ kind: 'ok', processor: '39', circuitId: '13' })
    if (r1.kind === 'ok') expect(r1.pins?.name).toBe('Adder16')

    expect(parseCheckPaste('/app/?p=222&c=1023')).toMatchObject({ kind: 'ok', processor: '222', circuitId: '1023', pins: null })
    expect(parseCheckPaste('/check/?p=0&c=4')).toMatchObject({ kind: 'ok', processor: '0', circuitId: '4', pins: null })
    expect(parseCheckPaste('39, 13')).toMatchObject({ kind: 'ok', processor: '39', circuitId: '13', pins: null })
    expect(parseCheckPaste('39 #13')).toMatchObject({ kind: 'ok', processor: '39', circuitId: '13', pins: null })
    expect(parseCheckPaste(`${PROC_A} 13`)).toMatchObject({ kind: 'ok', processor: PROC_A, circuitId: '13', pins: null })
  })

  it('rejects bad processors, bad circuit ids, XSS payloads, oversized pastes, and third-party URLs', () => {
    expect(validateCheckFields('abc', '13')).toMatchObject({ kind: 'error', code: 'bad_processor' })
    expect(validateCheckFields('1234567890', '13')).toMatchObject({ kind: 'error', code: 'bad_processor' })
    expect(validateCheckFields('39', '-1')).toMatchObject({ kind: 'error', code: 'bad_circuit' })
    expect(validateCheckFields('39', '123456789012345678901')).toMatchObject({ kind: 'error', code: 'bad_circuit' })

    expect(parseCheckPaste('<script>alert(1)</script> 13')).toMatchObject({ kind: 'error', code: 'bad_processor' })
    expect(parseCheckPaste('javascript:alert(1)')).toMatchObject({ kind: 'error', code: 'unknown_url' })
    expect(parseCheckPaste('https://www.oklink.com/xlayer/address/0x1234')).toMatchObject({ kind: 'error', code: 'unknown_url' })
    expect(parseCheckPaste('https://marketplace.example.com/c/?p=39&c=13')).toMatchObject({ kind: 'error', code: 'unknown_url' })
    expect(parseCheckPaste('x'.repeat(MAX_PASTE_LEN + 1))).toMatchObject({ kind: 'error', code: 'too_long' })
    expect(parseCheckPaste('/c/?p=39&c=13&n=v1~Bad~<img/onerror=1>.0.b~y.0.b')).toMatchObject({ kind: 'error', code: 'pins_malformed' })
  })
})

describe('on-chain execution check helper', () => {
  it('reports all matches and honest mismatches', async () => {
    const flat = flatten(decodeNetlist(NAND_A, 2, 1))
    const ok = await runOnChainCheck(PROC_B, 1n, flat, {
      evalOnChain: async (_p, _c, hex) => (hex === '0x03' ? '0x00' : '0x01'),
      stepOnChain: async () => ({ newState: '0x', outputs: '0x' }),
    })
    expect(ok.status).toBe('ok')
    expect(ok.matched).toBe(4)
    expect(ok.total).toBe(4)

    const mismatch = await runOnChainCheck(PROC_B, 1n, flat, {
      evalOnChain: async () => '0x00',
      stepOnChain: async () => ({ newState: '0x', outputs: '0x' }),
    })
    expect(mismatch.status).toBe('mismatch')
    expect(mismatch.matched).toBe(1)
    expect(mismatch.total).toBe(4)
  })
})

describe('CheckApp (/check/) UI', () => {
  it('renders full check report in EN, updates shareable URL, passes axe, and shows neutral checklist', async () => {
    const user = userEvent.setup()
    const subRef: DirectRefInfo = {
      processor: PROC_B,
      circuitId: 2n,
      nIn: 2,
      nOut: 1,
      nState: 0,
      gateCount: 3,
      nand: 3,
      latch: 0,
      ref: 0,
    }
    const circuit = makeCircuit(PROC_A, 13n, netlists.adder.netlist as Hex, netlists.adder.nIn, netlists.adder.nOut, [subRef])
    const load = vi.fn(async () => circuit)
    const verifyEval = vi.fn(async (_p, _c, hex) => {
      // Real local adder answer for any 32-bit input
      const b = hex.slice(2)
      const lo = parseInt(b.slice(0, 2), 16) | (parseInt(b.slice(2, 4), 16) << 8)
      const hi = parseInt(b.slice(4, 6), 16) | (parseInt(b.slice(6, 8), 16) << 8)
      const sum = lo + hi
      const out = [sum & 0xff, (sum >> 8) & 0xff, (sum >> 16) & 0xff]
        .map((x) => x.toString(16).padStart(2, '0'))
        .join('')
      return `0x${out}` as Hex
    })
    const verifyStep = vi.fn(async () => ({ newState: '0x' as Hex, outputs: '0x' as Hex }))
    const ownerOf = vi.fn(async () => HOLDER_ADDR)

    render(
      <CheckApp
        load={load}
        verifyEval={verifyEval}
        verifyStep={verifyStep}
        ownerOf={ownerOf}
        search="?p=39&c=13"
      />,
    )

    expect(await screen.findByRole('heading', { level: 2, name: 'Adder16' })).toBeTruthy()
    await waitFor(() =>
      expect(screen.getByText(/X Layer gave the same answer as the circuit's own design in 4 of 4 checks/)).toBeTruthy(),
    )

    // Size & holder
    expect(screen.getByText('32 bits')).toBeTruthy()
    expect(screen.getByText('17 bits')).toBeTruthy()
    const holderLink = screen.getByRole('link', { name: /0x983317…4a959E/ }) as HTMLAnchorElement
    expect(holderLink.getAttribute('href')).toBe(`https://www.oklink.com/xlayer/address/${HOLDER_ADDR}`)

    // Copies section shows scope + not-done for 32-bit adder
    const copiesCard = screen.getByRole('region', { name: 'Copies' })
    expect(copiesCard.textContent).toContain('Same-function check not done')
    expect(copiesCard.textContent).toContain('snapshot at block')

    // Builds on section links to REF sub-circuit
    const buildsCard = screen.getByRole('region', { name: 'Builds on' })
    const refLink = within(buildsCard).getByRole('link') as HTMLAnchorElement
    expect(refLink.getAttribute('href')).toBe(`/check/?p=${PROC_B}&c=2`)
    expect(buildsCard.textContent).toContain('3 NAND')

    // Shareable URL updated + links to /c/ and /app/
    expect(location.search).toContain('p=39')
    expect(location.search).toContain('c=13')
    expect(screen.getByRole('link', { name: 'Circuit page' }).getAttribute('href')).toContain('/c/?p=39&c=13')
    expect(screen.getByRole('link', { name: 'Open in generator' }).getAttribute('href')).toContain('/app/?p=39&c=13')

    // Try it works interactively
    const tryPanel = screen.getByRole('region', { name: 'Try it' })
    const aInput = within(tryPanel).getByLabelText(/^a\b/) as HTMLInputElement
    const bInput = within(tryPanel).getByLabelText(/^b\b/) as HTMLInputElement
    await user.clear(aInput)
    await user.type(aInput, '10')
    await user.clear(bInput)
    await user.type(bInput, '25')
    expect(tryPanel.querySelector('[data-try-output="sum"]')?.textContent).toBe('35')

    // Things to check yourself
    expect(screen.getByRole('region', { name: 'Things to check yourself' })).toBeTruthy()

    const { violations } = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
    })
    expect(violations).toEqual([])
  })

  it('accepts a pasted Pinout link with n= pin names and renders in Chinese', async () => {
    setLang('zh')
    const user = userEvent.setup()
    const load = vi.fn(async () => makeCircuit(PROC_B, 5n, NAND_A, 2, 1))
    const verifyEval = vi.fn(async (_p, _c, hex) => (hex === '0x03' ? '0x00' : '0x01') as Hex)
    const verifyStep = vi.fn(async () => ({ newState: '0x' as Hex, outputs: '0x' as Hex }))
    const customN = 'v1~GateCheck~inA.0.b-inB.1.b~outY.0.b'

    render(<CheckApp load={load} verifyEval={verifyEval} verifyStep={verifyStep} />)

    const pasteInput = screen.getByLabelText(/粘贴 Pinout 链接/)
    await user.type(pasteInput, `/c/?p=12&c=5&n=${customN}`)
    await user.click(screen.getByRole('button', { name: '检查' }))

    expect(await screen.findByRole('heading', { level: 2, name: 'GateCheck' })).toBeTruthy()
    expect(screen.getByRole('region', { name: '请自行核对的事项' })).toBeTruthy()
    await waitFor(() => {
      expect(location.search).toContain(`n=${customN}`)
      expect(location.search).toContain('lang=zh')
    })
  })

  it('rejects XSS and external URLs in the paste box without calling RPC', async () => {
    const user = userEvent.setup()
    const load = vi.fn()
    const verifyEval = vi.fn()
    const verifyStep = vi.fn()

    render(<CheckApp load={load} verifyEval={verifyEval} verifyStep={verifyStep} />)

    const pasteInput = screen.getByLabelText(/Paste a Pinout link/)
    await user.type(pasteInput, 'https://example.com/token/42')
    await user.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByRole('alert').textContent).toContain('cannot verify links from other sites')
    expect(load).not.toHaveBeenCalled()

    await user.clear(pasteInput)
    await user.type(pasteInput, '<img src=x onerror=alert(1)> 13')
    await user.click(screen.getByRole('button', { name: 'Check' }))

    expect(screen.getByRole('alert')).toBeTruthy()
    expect(document.querySelector('img[onerror]')).toBeNull()
    expect(load).not.toHaveBeenCalled()
  })

  it('fails fast on RPC timeout with a Try again button', async () => {
    vi.useFakeTimers()
    try {
      let attempt = 0
      const load = vi.fn(() => {
        attempt++
        if (attempt === 1) return new Promise<never>(() => {})
        return Promise.resolve(makeCircuit(LIMITER_ADDR, 1023n, netlists.limiter.netlist as Hex, netlists.limiter.nIn, netlists.limiter.nOut))
      })
      const verifyEval = vi.fn(async () => '0x00' as Hex)
      const verifyStep = vi.fn(async () => ({ newState: '0x00' as Hex, outputs: '0x00' as Hex }))

      render(
        <CheckApp
          load={load}
          verifyEval={verifyEval}
          verifyStep={verifyStep}
          search="?p=222&c=1023"
          loadTimeoutMs={13_000}
        />,
      )

      expect(screen.getByRole('status').textContent).toContain('Reading the real circuit')

      await vi.advanceTimersByTimeAsync(13_100)

      const alert = screen.getByRole('alert')
      expect(alert.textContent).toContain('X Layer RPC did not answer')
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      await vi.advanceTimersByTimeAsync(50)

      expect(load).toHaveBeenCalledTimes(2)
      expect(screen.getByRole('heading', { level: 2, name: 'RateLimiter1023' })).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })
})
