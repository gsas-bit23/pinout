// @vitest-environment jsdom
import axe from 'axe-core'
import { existsSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { movePin } from '../web/app/App.tsx'
import { highlight } from '../web/highlight.ts'
import { DOCS, fillPage } from '../web/parts.ts'

const read = (p: string) => readFileSync(p, 'utf8')
const gas = JSON.parse(read('data/gas.json'))
const fileFor = (path: string) => `web${path}${path.endsWith('/') ? 'index' : ''}.html`
const open = (path: string) => new DOMParser().parseFromString(fillPage(read(fileFor(path)), fileFor(path).slice(3), read), 'text/html')
const PAGES = ['/', '/app/', '/404', ...DOCS.map((d) => d.path)]

it('shows the measured gas of every circuit', () => {
  const rows = [...open('/').querySelectorAll('.gas tbody tr')].map((r) => [r.querySelector('a')!, ...r.querySelectorAll('td')].map((c) => c.textContent))
  expect(rows).toEqual(gas.rows.map((r: any) => [r.title, r.live.toLocaleString('en'), r.compiled.toLocaleString('en'), `${Math.round(r.live / r.compiled)}×`]))
})

it('links the live circuit to the generator and the explorer', () => {
  const links = [...open('/').querySelectorAll<HTMLAnchorElement>('#live a')].map((a) => a.getAttribute('href'))
  const t = JSON.parse(read('deployments/xlayer.json'))
  expect(links).toEqual(expect.arrayContaining([`/app/?p=${t.processorNumber}&c=${t.circuitId}`, `https://www.oklink.com/xlayer/tx/${t.tapeoutTx}`, `https://www.oklink.com/xlayer/address/${t.vault}`]))
})

it('has no broken internal links or unfilled parts on any page', () => {
  for (const page of PAGES) {
    const doc = open(page)
    expect(doc.documentElement.outerHTML).not.toMatch(/<!-- @|SITE_HOST|@(gas|tests|live)-?/)
    for (const a of doc.querySelectorAll('a[href^="/"], a[href^="#"]')) {
      const [path, id] = a.getAttribute('href')!.replace(/\?.*$/, '').split('#')
      expect(existsSync(fileFor(path || page)), `${page} links to ${path}`).toBe(true)
      if (id) expect(open(path || page).getElementById(id), `${page} links to #${id}`).toBeTruthy()
    }
  }
})

it('leads through every docs page in order', () => {
  const seen = []
  for (let path: string | null | undefined = '/docs/'; path; ) {
    seen.push(path)
    const doc = open(path)
    expect(doc.querySelector('.side [aria-current=page]')!.getAttribute('href')).toBe(path)
    path = doc.querySelector('.pager .next')?.getAttribute('href')
  }
  expect(seen).toEqual(DOCS.map((d) => d.path))
})

it('moves a pin and keeps bit ranges in order', () => {
  const pin = (name: string, bitOffset: number, bitWidth: number) => ({ name, bitOffset, bitWidth, type: 'uint' as const })
  const moved = movePin([pin('a', 0, 8), pin('b', 8, 4), pin('c', 14, 2)], 0, 1)
  expect(moved.map((p) => [p.name, p.bitOffset])).toEqual([['b', 0], ['a', 4], ['c', 14]])
})

it('escapes code when highlighting it', () => {
  expect(highlight('x = "<img>"; // <b>', 'sol')).toBe('x = <span class="s">"&lt;img&gt;"</span>; <span class="c">// &lt;b&gt;</span>')
})

it('has no detectable accessibility problems on any page', async () => {
  for (const page of PAGES) {
    document.body.innerHTML = open(page).body.innerHTML
    const { violations } = await axe.run(document.body, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } })
    expect(violations.map((v) => `${page} ${v.id}: ${v.nodes[0]!.html}`)).toEqual([])
  }
})
