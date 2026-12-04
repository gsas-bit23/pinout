// @vitest-environment jsdom
import axe from 'axe-core'
import { readFileSync } from 'node:fs'
import { beforeEach, expect, it, vi } from 'vitest'
import saved from '../data/netlists.json'
import { movePin } from '../web/app/App.tsx'
import { mountGas, showRow } from '../web/gas.ts'
import { mountHero } from '../web/hero.ts'
import { highlight } from '../web/highlight.ts'
import { codeTabs, gasChart, gasTable, pins, probe, samples, tapeoutTable } from '../web/parts.ts'
import { mountLimiter } from '../web/limiter.ts'
import { mountProbe } from '../web/probe.ts'
import { wireTabs } from '../web/tabs.ts'

const gas = JSON.parse(readFileSync('data/gas.json', 'utf8'))
const page = readFileSync('web/index.html', 'utf8')
  .replace('<!-- @probe -->', probe)
  .replace('<!-- @limiter-in -->', () => pins(2, 0n, '2 input pins'))
  .replace('<!-- @limiter-out -->', () => pins(3, 6n, '3 output pins'))
  .replace('<!-- @tapeout -->', () => tapeoutTable(JSON.parse(readFileSync('deployments/xlayer.json', 'utf8'))))
  .replace('<!-- @pins-in -->', () => pins(32, 0n, '32 input pins'))
  .replace('<!-- @pins-out -->', () => pins(17, 0n, '17 output pins'))
  .replace('<!-- @gas-chart -->', () => gasChart(gas.rows))
  .replace('<!-- @gas-table -->', () => gasTable(gas.rows))
  .replace('<!-- @code -->', () => codeTabs(samples((p) => readFileSync(p, 'utf8'))))
const $ = (s: string) => document.querySelector<HTMLElement>(s)!
const flush = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => {
  document.body.innerHTML = page.slice(page.indexOf('<body>') + 6, page.indexOf('<script'))
  HTMLCanvasElement.prototype.getContext = (() => null) as never
  window.matchMedia = (() => ({ matches: true })) as never
})

it('flips a pin of the live circuit and shows the named outputs', async () => {
  const ask = vi.fn(async () => '66')
  mountProbe(saved.segment, ask)
  expect($('#probe-says').textContent).toBe('digit 5 lights a, c, d, f, g')
  $('.in [data-bit="0"]').click() // 5 becomes 4
  expect($('.in [data-bit="0"]').getAttribute('aria-checked')).toBe('false')
  expect($('#probe-in').textContent).toBe('04')
  expect($('#probe-says').textContent).toBe('digit 4 lights b, c, f, g')
  expect($('[data-seg=a]').classList.contains('on')).toBe(false)
  $('#probe-check').click()
  await flush()
  expect(ask).toHaveBeenCalledWith(5, '04')
  expect($('#probe-status').textContent).toMatch(/Same answer/)
})

it('refuses the fourth withdrawal until a new window starts', () => {
  mountLimiter(saved.limiter)
  const said = ['call', 'call', 'call', 'call', 'reset', 'call'].map((b) => ($(`#limiter-${b}`).click(), $('#limiter-says').textContent))
  expect(said).toEqual(['Allowed, 2 left.', 'Allowed, 1 left.', 'Allowed, 0 left.', 'Refused until a new window starts.', 'New window, 3 left.', 'Allowed, 2 left.'])
  expect($('#limiter-used').textContent).toBe('1')
})

it('explains a pin when it is focused', () => {
  mountProbe(saved.segment)
  $('.out [data-bit="6"]').focus()
  expect($('#pin-info').textContent).toBe('g is a bool at bit offset 6, 1 bit wide.')
})

it('packs the hero numbers and confirms the answer with the circuit', async () => {
  mountHero(saved.adder, async () => '090600')
  const input = $('#a') as HTMLInputElement
  input.value = '1200'
  input.dispatchEvent(new Event('input', { bubbles: true }))
  expect($('#bytes').textContent).toBe('b0045901')
  expect($('#sum').textContent).toBe('1545')
  await vi.waitFor(() => expect($('#status').textContent).toBe('Answered by the live circuit on X Layer.'))
  input.value = '70000'
  input.dispatchEvent(new Event('input', { bubbles: true }))
  expect(input.getAttribute('aria-invalid')).toBe('true')
})

it('switches code tabs by click and keyboard', () => {
  wireTabs($('#code'))
  $('#t-test').click()
  expect($('#p-library').hidden).toBe(true)
  expect($('#p-test').textContent).toContain('test_compiledMatchesLive')
  $('#t-test').dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }))
  expect(document.activeElement).toBe($('#t-profile'))
  expect(JSON.parse($('#p-profile').textContent!).name).toBe('Adder16')
})

it('gives the gas chart a matching table, a log scale and fresh numbers', () => {
  mountGas()
  const rows = [...document.querySelectorAll('.as-table tbody tr')].map((r) => [...r.children].map((c) => c.textContent))
  expect(rows).toEqual(gas.rows.map((r: any) => [r.title, ...[r.gates, r.live, r.compiled].map((x) => x.toLocaleString('en')), `${Math.round(r.live / r.compiled)}×`]))
  ;($('[value=log]') as HTMLInputElement).click()
  expect($('#chart').dataset.scale).toBe('log')
  showRow({ dir: 'adder16', live: 1_000_000, compiled: 10_000 })
  expect($('.bars [data-row=adder16]').textContent).toContain('100×')
  expect($('.as-table [data-row=adder16]').textContent).toContain('1,000,000')
})

it('moves a pin and keeps bit ranges in order', () => {
  const pin = (name: string, bitOffset: number, bitWidth: number) => ({ name, bitOffset, bitWidth, type: 'uint' as const })
  const moved = movePin([pin('a', 0, 8), pin('b', 8, 4), pin('c', 14, 2)], 0, 1)
  expect(moved.map((p) => [p.name, p.bitOffset])).toEqual([['b', 0], ['a', 4], ['c', 14]])
})

it('escapes code when highlighting it', () => {
  expect(highlight('x = "<img>"; // <b>', 'sol')).toBe('x = <span class="s">"&lt;img&gt;"</span>; <span class="c">// &lt;b&gt;</span>')
})

it('has no detectable accessibility problems', async () => {
  const { violations } = await axe.run(document.body, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } })
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]!.html}`)).toEqual([])
})
