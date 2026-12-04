// The landing page's rate limiter: circuit 1023's real gates, stepped in the browser.
import { decodeNetlist, evaluate, flatten } from '../src/core/netlist.ts'
import { createDie } from './die.ts'

interface Saved { netlist: string; nIn: number; nOut: number }
const CALL = 1n
const NEW_WINDOW = 2n

export function mountLimiter(saved: Saved) {
  const circuit = flatten(decodeNetlist(saved.netlist, saved.nIn, saved.nOut))
  const root = document.getElementById('limiter')!
  const says = document.getElementById('limiter-says')!
  const [inPins, outPins] = [...root.querySelectorAll('.pins')].map((s) => [...s.querySelectorAll('rect')])
  const die = createDie(root.querySelector('canvas')!, circuit, 'down')
  let state = 0n

  function step(inputs: bigint, ms = 450) {
    const r = evaluate(circuit, inputs, state)
    die.set(inputs, state, ms)
    state = r.state
    inPins!.forEach((p, i) => p.classList.toggle('on', !!((inputs >> BigInt(i)) & 1n)))
    outPins!.forEach((p, i) => p.classList.toggle('on', !!((r.outputs >> BigInt(i)) & 1n)))
    document.getElementById('limiter-used')!.textContent = String(state)
    return { allow: !!(r.outputs & 1n), left: `${r.outputs >> 1n} left` }
  }

  document.getElementById('limiter-call')!.addEventListener('click', () => {
    const { allow, left } = step(CALL)
    says.textContent = allow ? `Allowed, ${left}.` : 'Refused until a new window starts.'
  })
  document.getElementById('limiter-reset')!.addEventListener('click', () => {
    says.textContent = `New window, ${step(NEW_WINDOW).left}.`
  })
  step(0n, 0)
}
