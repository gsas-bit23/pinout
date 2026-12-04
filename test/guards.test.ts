import { afterEach, expect, it, vi } from 'vitest'
// @ts-expect-error plain JavaScript module
import { broadcasting, intrinsicGas } from '../scripts/mainnet.mjs'

const argv = process.argv
afterEach(() => {
  process.argv = argv
  vi.unstubAllEnvs()
})

it('simulates by default', () => expect(broadcasting()).toBe(false))
it('refuses the flag without the environment confirmation', () => {
  process.argv = [...argv, '--broadcast']
  expect(() => broadcasting()).toThrow('Nothing was sent')
})
it('refuses the environment confirmation without the flag', () => {
  vi.stubEnv('CONFIRM_MAINNET', 'yes')
  expect(() => broadcasting()).toThrow('Nothing was sent')
})
it('counts calldata gas', () => expect(intrinsicGas('0x00ff')).toBe(21_020n))
