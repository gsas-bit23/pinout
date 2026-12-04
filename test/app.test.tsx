// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/preact'
import userEvent from '@testing-library/user-event'
import axe from 'axe-core'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { decodeNetlist, flatten } from '../src/core/netlist.ts'
import { App } from '../web/app/App.tsx'

const limiter = JSON.parse(readFileSync('examples/rate-limiter/netlist.json', 'utf8'))
const address = '0x10Af08Dc3A03076D6E58054392c357bA22873C24' as const
const make = (netlist: `0x${string}`, nIn: number, nOut: number, circuitId: bigint) => {
  const circuit = decodeNetlist(netlist, nIn, nOut)
  return { processor: address, circuitId, netlist, circuit, flat: flatten(circuit) }
}
const load = vi.fn(async (_p: string, c: string) => {
  if (c === '404') throw new Error('Circuit #404 was not found')
  return c === '7' ? make(limiter.netlist, 2, 3, 7n) : make('0x00000002000003', 2, 1, 5n)
})
const measure = vi.fn(async () => ({ liveGas: 60000, compiledGas: 1000, matches: 16, samples: 16 }))

beforeEach(() => localStorage.clear())
afterEach(cleanup)

async function open(id: string) {
  const user = userEvent.setup()
  render(<App load={load} measure={measure} />)
  await user.type(screen.getByLabelText('Processor number or address'), '12')
  await user.type(screen.getByLabelText('Circuit id'), id)
  await user.click(screen.getByRole('button', { name: 'Load circuit' }))
  return user
}
const code = () => screen.getByRole('tabpanel').textContent!

it('loads a circuit, names a pin and shows the library, test and profile', async () => {
  const user = await open('5')
  const name = await screen.findByLabelText('Input 1 name')
  await user.clear(name)
  await user.type(name, 'approved')
  expect(code()).toContain('bool approved; // bit 0')
  await user.click(screen.getByRole('tab', { name: 'Test' }))
  expect(code()).toContain('contract Circuit5PinoutTest is Test')
  await user.click(screen.getByRole('tab', { name: 'Pins' }))
  expect(JSON.parse(code()).inputs[0].name).toBe('approved')
})

it('answers as you try values', async () => {
  const user = await open('5')
  const answer = await screen.findByLabelText('out0 answer')
  expect(answer.textContent).toBe('true')
  await user.click(screen.getByLabelText('Try in0'))
  await user.click(screen.getByLabelText('Try in1'))
  expect(answer.textContent).toBe('false')
})

it('marks a bad pin name and hides the code until it is fixed', async () => {
  const user = await open('5')
  const name = await screen.findByLabelText('Input 1 name')
  await user.clear(name)
  await user.type(name, 'mapping')
  expect(screen.getByText(/reserved Solidity word/)).toBeTruthy()
  expect(screen.queryByRole('tabpanel')).toBeNull()
})

it('steps a circuit with memory', async () => {
  const user = await open('7')
  await user.click(await screen.findByLabelText('Try in0'))
  await user.click(screen.getByRole('button', { name: 'Next beat' }))
  await user.click(screen.getByRole('button', { name: 'Next beat' }))
  expect(screen.getByText('Memory').querySelector('output')!.textContent).toBe('2')
})

it('opens our taped-out circuit from a link, with its pin names and memory', async () => {
  const processor = '0x60918C204F3c94630D3D793738Fc36293c8405D6'
  const linked = async () => ({ ...make(limiter.netlist, 2, 3, 1023n), processor }) as never
  render(<App load={linked} measure={measure} initial={{ processor: '222', circuitId: '1023' }} />)
  expect(((await screen.findByLabelText('Input 2 name')) as HTMLInputElement).value).toBe('newWindow')
  expect(screen.getByText('Memory').textContent).toBe('Memory used0')
  expect(code()).toContain('CIRCUIT_ID = 1023')
})

it('measures gas on request', async () => {
  const user = await open('5')
  await user.click(await screen.findByRole('button', { name: 'Measure gas on X Layer' }))
  await waitFor(() => expect(within(screen.getByRole('region', { name: 'Gas' })).getByText(/60× less gas/)).toBeTruthy())
})

it('explains a circuit that does not exist', async () => {
  await open('404')
  expect((await screen.findByRole('alert')).textContent).toBe('Circuit #404 was not found')
})

it('has no detectable accessibility problems', async () => {
  await open('5')
  await screen.findByRole('tabpanel')
  const { violations } = await axe.run(document.body, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false }, 'page-has-heading-one': { enabled: false } } })
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]!.html}`)).toEqual([])
})
