// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import netlists from '../data/netlists.json'
import {
  bindDecodedPins,
  buildShareUrl,
  decodePinParam,
  decodeNetlist,
  encodePinParam,
  flatten,
  MAX_SHARE_PARAM_LEN,
  parseShareQuery,
  type Hex,
} from '../src/core/index.ts'
import { App } from '../web/app/App.tsx'
import { EXAMPLES } from '../web/app/examples.ts'
import { ShareApp } from '../web/c/ShareApp.tsx'
import { setLang } from '../web/i18n.ts'

const ADDER_ADDR = '0xCa6Fa40e0b548aBa9132F3f5050eE4C4c5eB7340' as const
const LIMITER_ADDR = '0x60918C204F3c94630D3D793738Fc36293c8405D6' as const
const UNNAMED_ADDR = '0x10Af08Dc3A03076D6E58054392c357bA22873C24' as const

const make = (processor: `0x${string}`, circuitId: bigint, netlist: Hex, nIn: number, nOut: number) => {
  const circuit = decodeNetlist(netlist, nIn, nOut)
  return { processor, circuitId, netlist, circuit, flat: flatten(circuit) }
}

beforeEach(() => {
  localStorage.clear()
  setLang('en')
  history.replaceState(null, '', '/c/')
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  setLang('en')
})

describe('share link encoding and validation', () => {
  it('round-trips every example profile compactly with only URL-safe unreserved characters', () => {
    for (const ex of EXAMPLES) {
      const encoded = encodePinParam(ex.profile)
      expect(encoded.length).toBeLessThan(120)
      expect(encoded).toMatch(/^[A-Za-z0-9_~.-]+$/)
      const decoded = decodePinParam(encoded)
      expect(decoded).toEqual({
        name: ex.profile.name,
        inputs: ex.profile.inputs,
        outputs: ex.profile.outputs,
        state: ex.profile.state,
      })
    }
  })

  it('rejects malformed, oversized, overlapping, reserved, and XSS link payloads', () => {
    expect(parseShareQuery('')).toEqual({ kind: 'empty' })
    expect(parseShareQuery('?c=13')).toMatchObject({ kind: 'error', code: 'missing_processor' })
    expect(parseShareQuery('?p=39')).toMatchObject({ kind: 'error', code: 'missing_circuit' })
    expect(parseShareQuery('?p=<script>alert(1)</script>&c=13')).toMatchObject({ kind: 'error', code: 'bad_processor' })
    expect(parseShareQuery('?p=39&c=-5')).toMatchObject({ kind: 'error', code: 'bad_circuit' })
    expect(parseShareQuery('?p=39&c=13&n=v2~Bad~a.0.b~b.0.b')).toMatchObject({ kind: 'error', code: 'pins_malformed' })
    expect(parseShareQuery('?p=39&c=13&n=v1~Bad~<img/onerror=1>.0.b~y.0.b')).toMatchObject({ kind: 'error', code: 'pins_malformed' })
    expect(parseShareQuery('?p=39&c=13&n=v1~Bad~a.0.16u-b.8.16u~sum.0.17u')).toMatchObject({ kind: 'error', code: 'pins_invalid' })
    expect(parseShareQuery('?p=39&c=13&n=v1~Bad~mapping.0.b~sum.0.b')).toMatchObject({ kind: 'error', code: 'pins_invalid' })
    expect(parseShareQuery('?p=39&c=13&n=v1~Bad~a.0.b-a.1.b~sum.0.b')).toMatchObject({ kind: 'error', code: 'pins_invalid' })
    expect(parseShareQuery('?p=39&c=13&n=v1~Bad~a.0.b~')).toMatchObject({ kind: 'error', code: 'pins_invalid' })
    const huge = `v1~Big~${'a.0.b-'.repeat(400)}z.1.b~out.0.b`
    expect(huge.length).toBeGreaterThan(MAX_SHARE_PARAM_LEN)
    expect(parseShareQuery(`?p=39&c=13&n=${huge}`)).toMatchObject({ kind: 'error', code: 'pins_too_long' })
  })

  it('rejects decoded pins that go past the real circuit bit count', () => {
    const decoded = decodePinParam('v1~TooWide~x.0.16u~y.0.b')
    const bound = bindDecodedPins(decoded, { chainId: 196, processor: ADDER_ADDR, circuitId: '5' }, { nIn: 4, nOut: 7, nState: 0 })
    expect(bound.ok).toBe(false)
    if (!bound.ok) expect(bound.message).toContain('goes past the last bit')
  })
})

describe('ShareApp (/c/)', () => {
  it('renders a shared named circuit, carries custom names to generator, evaluates, and verifies on chain', async () => {
    const user = userEvent.setup()
    const load = vi.fn(async () => make(ADDER_ADDR, 13n, netlists.adder.netlist as Hex, netlists.adder.nIn, netlists.adder.nOut))
    const verifyEval = vi.fn(async () => '0x090600' as Hex)
    const customN = 'v1~MyAdder~leftVal.0.16u-rightVal.16.16u~totalSum.0.17u'

    render(<ShareApp load={load} verifyEval={verifyEval} search={`?p=39&c=13&n=${customN}`} />)

    expect(await screen.findByRole('heading', { level: 1, name: 'MyAdder' })).toBeTruthy()
    const inCard = screen.getByRole('region', { name: 'What goes in' })
    const outCard = screen.getByRole('region', { name: 'What comes out' })
    expect(within(inCard).getByText('leftVal')).toBeTruthy()
    expect(within(inCard).getByText('rightVal')).toBeTruthy()
    expect(within(outCard).getByText('totalSum')).toBeTruthy()
    expect(screen.queryByText('Pins not named yet')).toBeNull()

    const genLink = screen.getByRole('link', { name: 'Open in generator' }) as HTMLAnchorElement
    expect(genLink.getAttribute('href')).toContain('/app/?p=39&c=13')
    expect(genLink.getAttribute('href')).toContain(`n=${customN}`)

    const checkLink = screen.getByRole('link', { name: 'Check before you buy' }) as HTMLAnchorElement
    expect(checkLink.getAttribute('href')).toContain('/check/?p=39&c=13')
    expect(checkLink.getAttribute('href')).toContain(`n=${customN}`)

    const tryPanel = screen.getByRole('region', { name: 'Try it' })
    const leftInput = within(tryPanel).getByLabelText(/^leftVal\b/) as HTMLInputElement
    const rightInput = within(tryPanel).getByLabelText(/^rightVal\b/) as HTMLInputElement
    await user.clear(leftInput)
    await user.type(leftInput, '1200')
    await user.clear(rightInput)
    await user.type(rightInput, '345')
    expect(tryPanel.querySelector('[data-try-output="totalSum"]')?.textContent).toBe('1545')

    await user.click(within(tryPanel).getByRole('button', { name: 'Verify on X Layer' }))
    await waitFor(() => expect(within(tryPanel).getByText('Matches the live circuit')).toBeTruthy())
    expect(verifyEval).toHaveBeenCalledWith(ADDER_ADDR, 13n, '0xb0045901')

    const { violations } = await axe.run(document.body, {
      rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
    })
    expect(violations).toEqual([])
  })

  it('handles an unnamed circuit honestly with default bits and a generator link', async () => {
    const load = vi.fn(async () => make(UNNAMED_ADDR, 5n, '0x00000002000003', 2, 1))

    render(<ShareApp load={load} search="?p=12&c=5" />)

    expect(await screen.findByText('Pins not named yet')).toBeTruthy()
    expect(screen.getByRole('link', { name: /Name pins in generator/ })).toBeTruthy()
    expect(document.querySelector('[data-try-output="out0"]')?.textContent).toBe('true')
  })

  it('steps and verifies a stateful shared circuit on chain', async () => {
    const user = userEvent.setup()
    const load = vi.fn(async () => make(LIMITER_ADDR, 1023n, netlists.limiter.netlist as Hex, netlists.limiter.nIn, netlists.limiter.nOut))
    const verifyStep = vi.fn(async () => ({ newState: '0x01' as Hex, outputs: '0x05' as Hex }))
    const limProfile = EXAMPLES[0]!.profile
    const href = buildShareUrl({ processor: '222', circuitId: '1023', profile: limProfile })

    render(<ShareApp load={load} verifyStep={verifyStep} search={href.slice(href.indexOf('?'))} />)

    const tryPanel = await screen.findByRole('region', { name: 'Try it' })
    await user.click(within(tryPanel).getByRole('button', { name: 'Step' }))
    expect(tryPanel.querySelector('[data-try-output="allow"]')?.textContent).toBe('true')
    expect(tryPanel.querySelector('[data-try-state="used"]')?.textContent).toBe('1')

    await user.click(within(tryPanel).getByRole('button', { name: 'Verify on X Layer' }))
    await waitFor(() => expect(within(tryPanel).getByText(/Matches the live circuit/)).toBeTruthy())
    expect(verifyStep).toHaveBeenCalledWith(LIMITER_ADDR, 1023n, '0x00', '0x01')
  })

  it('rejects bad and XSS links gracefully without calling RPC or injecting HTML', async () => {
    const load = vi.fn()
    render(<ShareApp load={load} search="?p=<img%20src=x%20onerror=alert(1)>&c=13" />)

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('This circuit link cannot be opened')
    expect(load).not.toHaveBeenCalled()
    expect(document.querySelector('img[onerror]')).toBeNull()
  })

  it('opens shared pin names in the Generator and provides Share + TypeScript/JavaScript tabs', async () => {
    const user = userEvent.setup()
    const load = vi.fn(async () => make(ADDER_ADDR, 13n, netlists.adder.netlist as Hex, netlists.adder.nIn, netlists.adder.nOut))
    const measure = vi.fn(async () => ({ liveGas: 1054725, compiledGas: 20043, matches: 16, samples: 16 }))
    const customN = 'v1~SharedAdder~xIn.0.16u-yIn.16.16u~zOut.0.17u'

    render(<App load={load} measure={measure} initial={{ processor: '39', circuitId: '13', encodedPins: customN }} />)

    expect(((await screen.findByLabelText('Input 1 name')) as HTMLInputElement).value).toBe('xIn')
    expect((screen.getByLabelText('Output 1 name') as HTMLInputElement).value).toBe('zOut')

    const sharePageLink = screen.getByRole('link', { name: 'Open share page' }) as HTMLAnchorElement
    expect(sharePageLink.getAttribute('href')).toContain('/c/?p=39&c=13&n=v1~SharedAdder~xIn.0.16u-yIn.16.16u~zOut.0.17u')

    await user.click(screen.getByRole('tab', { name: 'TypeScript' }))
    expect(screen.getByRole('tabpanel').textContent).toContain('export async function evaluate(')
    expect(screen.getByRole('tabpanel').textContent).toContain('xIn: bigint | number')

    await user.click(screen.getByRole('tab', { name: 'JavaScript' }))
    expect(screen.getByRole('tabpanel').textContent).toContain('export function packInputs(p)')
  })

  it('renders Chinese UI cleanly on /c/', async () => {
    setLang('zh')
    const load = vi.fn(async () => make(UNNAMED_ADDR, 5n, '0x00000002000003', 2, 1))
    render(<ShareApp load={load} search="?p=12&c=5&lang=zh" />)
    expect(await screen.findByText('引脚尚未命名')).toBeTruthy()
    expect(screen.getByRole('button', { name: '复制链接' })).toBeTruthy()
    expect(screen.getByRole('link', { name: '在生成器中打开' })).toBeTruthy()
    expect(screen.getByRole('link', { name: '购买前检查' }).getAttribute('href')).toContain('/check/?p=12&c=5&lang=zh')
  })

  it('fails fast with a Try again button when X Layer RPC never answers', async () => {
    vi.useFakeTimers()
    try {
      let attempt = 0
      const load = vi.fn(() => {
        attempt++
        if (attempt === 1) return new Promise<never>(() => {})
        return Promise.resolve(make(UNNAMED_ADDR, 5n, '0x00000002000003', 2, 1))
      })

      render(<ShareApp load={load} search="?p=12&c=5" loadTimeoutMs={13_000} />)
      expect(screen.getByRole('status').textContent).toContain('Reading the real circuit')

      await vi.advanceTimersByTimeAsync(13_100)

      const alert = screen.getByRole('alert')
      expect(alert.textContent).toContain('X Layer RPC did not answer')
      const retryBtn = screen.getByRole('button', { name: 'Try again' })
      fireEvent.click(retryBtn)
      await vi.advanceTimersByTimeAsync(50)

      expect(load).toHaveBeenCalledTimes(2)
      expect(screen.getByText('Pins not named yet')).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })
})
