// @vitest-environment jsdom
import axe from 'axe-core'
import { existsSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { movePin } from '../web/app/App.tsx'
import { highlight } from '../web/highlight.ts'
import { HERO_CIRCUITS } from '../web/motion/circuit.ts'
import { DOCS, fillPage } from '../web/parts.ts'
import { decodeNetlist, evaluate, flatten, packBits } from '../src/core/netlist.ts'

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

it('has Mises Browser dark-only color-scheme, TapeGit footer link, and no forbidden copy', () => {
  for (const page of PAGES) {
    const doc = open(page)
    expect(doc.querySelector('meta[name="color-scheme"]')?.getAttribute('content')).toBe('only dark')
    const tapegit = doc.querySelector<HTMLAnchorElement>('footer a[href="https://tapegit.com/repo.html?r=1025.2.222"]')
    expect(tapegit, `${page} includes TapeGit footer link`).toBeTruthy()
    expect(tapegit?.target).toBe('_blank')
    expect(tapegit?.rel).toContain('noopener')
    expect(doc.body.textContent).not.toMatch(/100\s*BEM|\baward\b|\bprize\b/i)
  }
})

it('matches hero circuit presets to real TAP-02 outputs and pins.json', () => {
  const adder = HERO_CIRCUITS.find((c) => c.id === 'adder16')!
  expect(adder.rawInputHex).toBe(`hex"${packBits(1200n | (345n << 16n), 32).slice(2)}"`)
  expect(adder.rawOutputHex).toBe(`hex"${packBits(1545n, 17).slice(2)}"`)

  const limiter = HERO_CIRCUITS.find((c) => c.id === 'limiter1023')!
  const net = JSON.parse(read('examples/rate-limiter/netlist.json'))
  const pins = JSON.parse(read('examples/rate-limiter-live/pins.json'))
  const flat = flatten(decodeNetlist(net.netlist, net.nIn, net.nOut))
  const res = evaluate(flat, 0x1n, 0x0n) // call=true, newWindow=false on fresh window
  expect(limiter.rawInputHex).toBe(`hex"${packBits(0x1n, flat.nIn).slice(2)}"`)
  expect(limiter.rawOutputHex).toBe(`hex"${packBits(res.outputs, flat.nOut).slice(2)}"`)
  expect(limiter.outputs.map((o) => o.name)).toEqual(pins.outputs.map((o: any) => o.name))
  expect(limiter.outputs.find((o) => o.name === 'allow')?.value).toBe(String((res.outputs & 1n) === 1n))
  expect(limiter.outputs.find((o) => o.name === 'remaining')?.value).toBe(String((res.outputs >> 1n) & 3n))
  expect(limiter.state?.name).toBe(pins.state[0].name)
  expect(limiter.state?.value).toBe(`0 → ${res.state}`)
})

it('uses self-hosted 3D hero media, lazy-loaded below-the-fold videos, and 3D logo mark', () => {
  const home = open('/')
  const heroVideo = home.querySelector<HTMLVideoElement>('video.hero-video')
  expect(heroVideo).toBeTruthy()
  expect(heroVideo?.hasAttribute('muted')).toBe(true)
  expect(heroVideo?.hasAttribute('playsinline')).toBe(true)
  expect(heroVideo?.hasAttribute('loop')).toBe(true)
  expect(heroVideo?.getAttribute('poster')).toBe('/media/hero-poster.webp')
  const heroSources = [...home.querySelectorAll<HTMLSourceElement>('video.hero-video source')]
  expect(heroSources.map((s) => s.type)).toEqual(['video/webm', 'video/mp4'])
  expect(heroSources.every((s) => s.dataset.srcDesktop?.startsWith('/media/') && s.dataset.srcPhone?.startsWith('/media/'))).toBe(true)

  const howVideos = [...home.querySelectorAll<HTMLVideoElement>('video[data-lazy-video]')]
  expect(howVideos).toHaveLength(3)
  expect(howVideos.every((v) => v.getAttribute('preload') === 'none')).toBe(true)

  const app = open('/app/')
  const exVideos = [...app.querySelectorAll<HTMLVideoElement>('video[data-lazy-video]')]
  expect(exVideos).toHaveLength(5)
  expect(exVideos.every((v) => v.getAttribute('preload') === 'none')).toBe(true)

  const logo = home.querySelector<HTMLImageElement>('header .brand-mark')
  expect(logo?.getAttribute('src')).toBe('/logo-mark.png')
})

it('has no detectable accessibility problems on any page', async () => {
  for (const page of PAGES) {
    document.body.innerHTML = open(page).body.innerHTML
    const { violations } = await axe.run(document.body, { rules: { 'color-contrast': { enabled: false }, region: { enabled: false } } })
    expect(violations.map((v) => `${page} ${v.id}: ${v.nodes[0]!.html}`)).toEqual([])
  }
})
