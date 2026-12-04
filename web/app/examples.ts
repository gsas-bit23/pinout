import adder from '../../examples/adder16/pins.json'
import mod3 from '../../examples/mod3-counter/pins.json'
import limiter from '../../examples/rate-limiter-live/pins.json'
import multiplier from '../../examples/multiplier8/pins.json'
import seven from '../../examples/seven-segment/pins.json'
import type { PinProfile } from '../../src/core/profile.ts'

const p = (x: unknown) => x as PinProfile
export const EXAMPLES = [
  { title: 'Rate limiter', processor: '222', circuitId: '1023', profile: p(limiter) },
  { title: '16-bit adder', processor: '39', circuitId: '13', profile: p(adder) },
  { title: 'Seven-segment decoder', processor: '39', circuitId: '5', profile: p(seven) },
  { title: '8 × 8-bit multiplier', processor: '39', circuitId: '12', profile: p(multiplier) },
  { title: 'Counter with memory', processor: '0', circuitId: '4', profile: p(mod3) },
]
export const circuitKey = (c: { processor: string; circuitId: string | bigint }) => `${c.processor}#${c.circuitId}`.toLowerCase()
export const exampleFor = (key: string) => EXAMPLES.find((e) => circuitKey(e.profile.circuit) === key)
