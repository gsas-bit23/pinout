// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import netlists from '../data/netlists.json'
import { decodeNetlist, flatten, type Hex } from '../src/core/netlist.ts'
import { App } from '../web/app/App.tsx'
import { setLang } from '../web/i18n.ts'

const ADDER_ADDR = '0xCa6Fa40e0b548aBa9132F3f5050eE4C4c5eB7340' as const
const LIMITER_ADDR = '0x60918C204F3c94630D3D793738Fc36293c8405D6' as const
const MOD3_ADDR = '0x839bdD6fa7A66416A609A735e11DE5411B98574e' as const

// A tiny 0-input, 1-output, 1-latch toggle circuit: LATCH(d = NAND(latch, latch)), out = latch
// Node 0=0, 1=1, 2=LATCH(d=3), 3=NAND(2,2) -> cycles state 0 -> 1 -> 0 -> 1
const TOGGLE_NETLIST = '0x0100000300000002000002' as const

const make = (processor: `0x${string}`, circuitId: bigint, netlist: Hex, nIn: number, nOut: number) => {
  const circuit = decodeNetlist(netlist, nIn, nOut)
  return { processor, circuitId, netlist, circuit, flat: flatten(circuit) }
}

const measure = vi.fn(async () => ({ liveGas: 1054725, compiledGas: 20043, matches: 16, samples: 16 }))

beforeEach(() => {
  localStorage.clear()
  setLang('en')
  history.replaceState(null, '', '/app/')
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  setLang('en')
})

describe('Try it panel in App', () => {
  it('runs Adder16 with defaults, updates on input, shows raw bytes, validates ranges, and verifies on X Layer', async () => {
    const user = userEvent.setup()
    const load = vi.fn(async () => make(ADDER_ADDR, 13n, netlists.adder.netlist as Hex, netlists.adder.nIn, netlists.adder.nOut))
    const verify = vi.fn(async () => '0x090600' as Hex)

    render(<App load={load} measure={measure} verify={verify} initial={{ processor: '39', circuitId: '13' }} />)

    const tryPanel = await screen.findByRole('region', { name: 'Try it' })
    const inTry = within(tryPanel)

    // Defaults: a=1200, b=345 -> sum=1545
    const aInput = inTry.getByLabelText(/^a\b/) as HTMLInputElement
    const bInput = inTry.getByLabelText(/^b\b/) as HTMLInputElement
    expect(aInput.value).toBe('1200')
    expect(bInput.value).toBe('345')
    expect(tryPanel.querySelector('[data-try-output="sum"]')?.textContent).toBe('1545')

    // Raw bytes toggle
    await user.click(inTry.getByLabelText('Show raw bytes'))
    expect(tryPanel.textContent).toContain('0xb0045901')
    expect(tryPanel.textContent).toContain('0x090600')

    // Verify on X Layer (matches)
    await user.click(inTry.getByRole('button', { name: 'Verify on X Layer' }))
    await waitFor(() => expect(inTry.getByText('Matches the live circuit')).toBeTruthy())
    expect(verify).toHaveBeenCalledWith(ADDER_ADDR, 13n, '0xb0045901')

    // Verify mismatch
    verify.mockResolvedValueOnce('0x000000')
    await user.click(inTry.getByRole('button', { name: 'Verify on X Layer' }))
    await waitFor(() => expect(inTry.getByText('Differs from the live circuit')).toBeTruthy())

    // Verify RPC failure shows friendly error
    verify.mockRejectedValueOnce(new Error('X Layer RPC did not answer. Wait a few seconds and try again'))
    await user.click(inTry.getByRole('button', { name: 'Verify on X Layer' }))
    await waitFor(() => expect(inTry.getByRole('alert').textContent).toContain('X Layer RPC did not answer'))

    // Invalid input: 70000 exceeds 16-bit max 65535
    await user.clear(aInput)
    await user.type(aInput, '70000')
    expect(aInput.getAttribute('aria-invalid')).toBe('true')
    expect(aInput.getAttribute('aria-describedby')).toBe('try-err-a')
    expect(inTry.getByRole('alert').textContent).toContain('65535')
    expect(tryPanel.querySelector('[data-try-output="sum"]')?.textContent).toBe('—')

    // Valid new values: 100 + 23 = 123
    await user.clear(aInput)
    await user.type(aInput, '100')
    await user.clear(bInput)
    await user.type(bInput, '23')
    await user.click(inTry.getByRole('button', { name: 'Run' }))
    expect(tryPanel.querySelector('[data-try-output="sum"]')?.textContent).toBe('123')
  })

  it('steps and resets the stateful rate limiter in the Try it panel', async () => {
    const user = userEvent.setup()
    const load = vi.fn(async () => make(LIMITER_ADDR, 1023n, netlists.limiter.netlist as Hex, netlists.limiter.nIn, netlists.limiter.nOut))

    render(<App load={load} measure={measure} initial={{ processor: '222', circuitId: '1023' }} />)

    const tryPanel = await screen.findByRole('region', { name: 'Try it' })
    const inTry = within(tryPanel)

    expect(inTry.getByText('Beat 0')).toBeTruthy()
    expect(tryPanel.querySelector('[data-try-state="used"]')?.textContent).toBe('0')
    expect(tryPanel.querySelector('[data-try-output="allow"]')?.textContent).toBe('—')

    const stepBtn = inTry.getByRole('button', { name: 'Step' })
    const results: string[] = []
    for (let i = 0; i < 4; i++) {
      await user.click(stepBtn)
      results.push(tryPanel.querySelector('[data-try-output="allow"]')?.textContent ?? '')
    }
    expect(results).toEqual(['true', 'true', 'true', 'false'])
    expect(inTry.getByText('Beat 4')).toBeTruthy()
    expect(tryPanel.querySelector('[data-try-state="used"]')?.textContent).toBe('3')

    await user.click(inTry.getByRole('button', { name: 'Reset' }))
    expect(inTry.getByText('Beat 0')).toBeTruthy()
    expect(tryPanel.querySelector('[data-try-state="used"]')?.textContent).toBe('0')
    expect(tryPanel.querySelector('[data-try-output="allow"]')?.textContent).toBe('—')
  })

  it('supports a 0-input stateful circuit with Step and Reset', async () => {
    const user = userEvent.setup()
    const load = vi.fn(async () => make(MOD3_ADDR, 99n, TOGGLE_NETLIST, 0, 1))

    render(<App load={load} measure={measure} initial={{ processor: '0', circuitId: '99' }} />)

    const tryPanel = await screen.findByRole('region', { name: 'Try it' })
    const inTry = within(tryPanel)
    expect(inTry.getByText(/no inputs/i)).toBeTruthy()
    expect(tryPanel.querySelector('[data-try-state="word"]')?.textContent).toBe('0')

    await user.click(inTry.getByRole('button', { name: 'Step' }))
    expect(tryPanel.querySelector('[data-try-state="word"]')?.textContent).toBe('1')
    expect(inTry.getByText('Beat 1')).toBeTruthy()

    await user.click(inTry.getByRole('button', { name: 'Reset' }))
    expect(tryPanel.querySelector('[data-try-state="word"]')?.textContent).toBe('0')
    expect(inTry.getByText('Beat 0')).toBeTruthy()
  })

  it('switches App UI to Chinese, preserves ?lang=zh in URL, and stays axe-clean', async () => {
    history.replaceState(null, '', '/app/?p=39&c=13&lang=zh')
    setLang('zh')
    const load = vi.fn(async () => make(ADDER_ADDR, 13n, netlists.adder.netlist as Hex, netlists.adder.nIn, netlists.adder.nOut))
    const verify = vi.fn(async () => '0x090600' as Hex)

    render(<App load={load} measure={measure} verify={verify} initial={{ processor: '39', circuitId: '13' }} />)

    const tryPanel = await screen.findByRole('region', { name: '试一试' })
    expect(within(tryPanel).getByRole('button', { name: '运行' })).toBeTruthy()
    expect(within(tryPanel).getByRole('button', { name: '在 X Layer 上验证' })).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Foundry 测试' })).toBeTruthy()
    expect(new URLSearchParams(location.search).get('lang')).toBe('zh')

    const { violations } = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false }, region: { enabled: false }, 'page-has-heading-one': { enabled: false } },
    })
    expect(violations.map((v) => `${v.id}: ${v.nodes[0]!.html}`)).toEqual([])
  })
})
