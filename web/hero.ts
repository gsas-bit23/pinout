// The hero adder: packs two numbers, lights the real gates, and checks the answer with X Layer (read-only eth_call).
import { decodeNetlist, evaluate, flatten, packBits, unpackBits } from '../src/core/netlist.ts'
import { createDie } from './die.ts'
import { askCircuit } from './rpc.ts'

const $ = <T extends Element = HTMLElement>(id: string) => document.getElementById(id) as unknown as T
const bytes = (hex: string) => hex.match(/../g)!

export function mountHero(saved: { netlist: string; nIn: number; nOut: number }, ask = askCircuit) {
  const circuit = flatten(decodeNetlist(saved.netlist, saved.nIn, saved.nOut))
  const form = $('bench')
  const die = createDie($<HTMLCanvasElement>('die'), circuit, 'down')
  const [inPins, outPins] = [...form.querySelectorAll('.pins')].map((s) => [...s.querySelectorAll('rect')])
  const inTags = [...form.querySelectorAll('.in-tags i')]
  const outTags = [...form.querySelectorAll('.out-tags i')]
  const handBytes = [...document.querySelectorAll('#bytes i')]
  const light = (pins: Element[], v: bigint) => pins.forEach((p, i) => p.classList.toggle('on', !!((v >> BigInt(i)) & 1n)))
  let turn = 0
  let timer = 0

  const read = () => ['a', 'b'].map((id) => $<HTMLInputElement>(id).value.trim())
  const pack = ([a, b]: string[]) => BigInt(Number(a) | 0) | (BigInt(Number(b) | 0) << 16n)

  function answer(out: bigint) {
    light(outPins!, out)
    bytes(packBits(out, 17).slice(2)).forEach((b, i) => (outTags[i]!.textContent = b))
    $('sum').textContent = String(out)
  }

  function update() {
    const values = read()
    const valid = values.map((v) => /^\d+$/.test(v) && Number(v) <= 65535)
    ;['a', 'b'].forEach((id, i) => $(id).setAttribute('aria-invalid', String(!valid[i])))
    clearTimeout(timer)
    const mine = ++turn
    if (!valid.every(Boolean)) {
      $('status').textContent = 'Each input is 16 bits wide: use 0 to 65535.'
      return
    }
    stop()
    const x = pack(values)
    const packed = packBits(x, 32).slice(2)
    bytes(packed).forEach((b, i) => (handBytes[i]!.textContent = inTags[i]!.textContent = b))
    $('va').textContent = String(Number(values[0]))
    $('vb').textContent = String(Number(values[1]))
    light(inPins!, x)
    const local = evaluate(circuit, x).outputs
    die.set(x, 0n, 500)
    answer(local)
    $('status').textContent = 'Checking with X Layer…'
    timer = window.setTimeout(async () => {
      try {
        const live = unpackBits(await ask(13, packed), 17)
        if (mine !== turn) return
        answer(live)
        $('status').textContent = live === local ? 'Answered by the live circuit on X Layer.' : 'Answered by the live circuit on X Layer. This page had computed something else.'
      } catch {
        if (mine === turn) $('status').textContent = 'Worked out in your browser. X Layer did not answer.'
      }
    }, 350)
  }
  form.addEventListener('input', update)
  form.addEventListener('submit', (e) => {
    e.preventDefault()
    update()
  })

  // The opening sequence. The page's HTML already holds the final frame, so stopping at any point is safe.
  let playing: Animation[] = []
  let scene = 0
  function stop() {
    scene++
    playing.forEach((a) => a.cancel())
    playing = []
  }
  const ease = 'cubic-bezier(.2,.7,.2,1)'
  const animate = (el: Element, frames: Keyframe[], duration: number, delay: number) =>
    playing.push(el.animate(frames, { duration, delay, easing: ease, fill: 'backwards' }))
  /** Starts `el` where `from` is now and lets it travel home. */
  const fly = (el: Element, from: Element, duration: number, delay: number) => {
    const [a, b] = [from.getBoundingClientRect(), el.getBoundingClientRect()]
    const x = a.left + a.width / 2 - b.left - b.width / 2
    const y = a.top + a.height / 2 - b.top - b.height / 2
    animate(el, [{ transform: `translate(${x}px,${y}px)`, opacity: 0 }, { opacity: 1, offset: 0.15 }, { transform: 'none', opacity: 1 }], duration, delay)
  }

  async function play() {
    stop()
    const mine = scene
    const x = pack(read())
    const wait = (ms: number) => new Promise<boolean>((r) => setTimeout(() => r(mine === scene), ms))
    const typed = [...document.querySelectorAll('.typed .seg')]
    const hand = document.querySelector('.hand code')!

    light(inPins!, 0n)
    light(outPins!, 0n)
    die.off()
    // 1. The packed call appears, large, where the readable one will be.
    const [h, t] = [hand.getBoundingClientRect(), document.querySelector('.typed code')!.getBoundingClientRect()]
    const grow = Math.min(1.7, (t.width || 1) / 310)
    const big = { transformOrigin: '0 0', transform: `translateY(${t.top - h.top}px) scale(${grow})` }
    animate(hand, [{ ...big, clipPath: 'inset(-9px 100% -9px 0)' }, { ...big, clipPath: 'inset(-9px -9px -9px 0)', offset: 0.28 }, { ...big, clipPath: 'inset(-9px -9px -9px 0)', offset: 0.7 }, { transformOrigin: '0 0', transform: 'none', clipPath: 'inset(-9px -9px -9px 0)' }], 2100, 0)
    typed.forEach((s, i) => animate(s, [{ clipPath: 'inset(-60px 100% -200px 0)' }, { clipPath: 'inset(-60px -9px -200px 0)' }], 420, 2250 + i * 300))
    // 2. Its bytes drop onto the pins they stand for.
    inTags.forEach((tag, i) => fly(tag, document.querySelector('.typed code')!, 700, 800 + i * 90))
    outTags.forEach((tag) => animate(tag, [{ opacity: 0 }, { opacity: 1 }], 250, 2450))
    animate($('sum'), [{ opacity: 0, transform: 'translateY(-1.2rem)' }, { opacity: 1, transform: 'none' }], 450, 2600)
    // 5. The two numbers rise from their ports into the typed call.
    fly($('va'), $('a'), 750, 2800)
    fly($('vb'), $('b'), 750, 2950)
    // 3. Pins light, 4. gates settle level by level and the output pins answer.
    if (!(await wait(1450))) return
    light(inPins!, x)
    await die.set(x, 0n, 950)
    if (mine === scene) light(outPins!, evaluate(circuit, pack(read())).outputs)
  }

  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const replay = $<HTMLButtonElement>('replay')
  die.set(pack(read()), 0n, 0)
  if (!calm && 'animate' in form) {
    replay.hidden = false
    replay.addEventListener('click', play)
    play()
  }
}
