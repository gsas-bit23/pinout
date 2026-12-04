// The landing page's pin diagram: flip real input pins, watch the real gates answer.
import { decodeNetlist, evaluate, flatten, packBits } from '../src/core/netlist.ts'
import { createDie } from './die.ts'
import { askCircuit } from './rpc.ts'

interface Saved { netlist: string; nIn: number; nOut: number }
const list = (s: string[]) => (s.length ? s.join(', ') : 'nothing')

export function mountProbe(saved: Saved, ask = askCircuit) {
  const circuit = flatten(decodeNetlist(saved.netlist, saved.nIn, saved.nOut))
  const root = document.getElementById('probe')!
  const $ = (id: string) => document.getElementById(id)!
  const inputs = [...root.querySelectorAll<HTMLElement>('.in [data-bit]')]
  const outputs = [...root.querySelectorAll<HTMLElement>('.out [data-bit]')]
  const die = createDie(root.querySelector('canvas')!, circuit, 'right')
  let value = 0n
  const hex = (v: bigint, bits: number) => packBits(v, bits).slice(2)

  function show(ms = 450) {
    const out = evaluate(circuit, value).outputs
    inputs.forEach((b, i) => {
      const on = (value >> BigInt(i)) & 1n
      b.setAttribute('aria-checked', String(!!on))
      b.querySelector('b')!.textContent = String(on)
    })
    const lit: string[] = []
    outputs.forEach((li, i) => {
      const on = !!((out >> BigInt(i)) & 1n)
      const name = li.querySelector('.lead-name')!.textContent!
      if (on) lit.push(name)
      li.classList.toggle('on', on)
      li.querySelector('b')!.textContent = on ? '1' : '0'
      root.querySelector(`[data-seg=${name}]`)!.classList.toggle('on', on)
    })
    $('probe-in').textContent = hex(value, saved.nIn)
    $('probe-out').textContent = hex(out, saved.nOut)
    $('probe-says').textContent = `digit ${value} lights ${list(lit)}`
    $('probe-status').textContent = ''
    $('seg-title').textContent = `Seven-segment display, lit: ${list(lit)}`
    die.set(value, 0n, ms)
  }

  inputs.forEach((b, i) =>
    b.addEventListener('click', () => {
      value ^= 1n << BigInt(i)
      show()
    }),
  )
  const explain = (el: HTMLElement) => {
    const i = Number(el.dataset.bit)
    $('pin-info').textContent = inputs.includes(el)
      ? `digit is a 4-bit number at bit offset 0. This pin is bit ${i} and adds ${1 << i}.`
      : `${el.querySelector('.lead-name')!.textContent} is a bool at bit offset ${i}, 1 bit wide.`
  }
  for (const el of [...inputs, ...outputs]) {
    el.addEventListener('pointerenter', () => explain(el))
    el.addEventListener('focus', () => explain(el))
    el.addEventListener('click', () => explain(el))
  }
  $('probe-check').addEventListener('click', async () => {
    const sent = value
    $('probe-status').textContent = 'Asking…'
    try {
      const reply = await ask(5, hex(sent, saved.nIn))
      if (sent !== value) return
      const same = reply === hex(evaluate(circuit, sent).outputs, saved.nOut)
      $('probe-status').textContent = same ? `X Layer replied ${reply}. Same answer.` : `X Layer replied ${reply}. That differs from this page.`
    } catch {
      if (sent === value) $('probe-status').textContent = 'X Layer did not answer. Try again in a few seconds.'
    }
  })
  value = 5n
  show(0)
}
