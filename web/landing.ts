import saved from '../data/netlists.json'
import { mountGas } from './gas.ts'
import { mountHero } from './hero.ts'
import { mountLimiter } from './limiter.ts'
import { mountProbe } from './probe.ts'
import { copyText, wireTabs } from './tabs.ts'

/** Runs once, shortly before the element scrolls into view. */
function near(id: string, run: () => void, rootMargin = '400px') {
  const el = document.getElementById(id)!
  new IntersectionObserver((seen, o) => {
    if (!seen.some((s) => s.isIntersecting)) return
    o.disconnect()
    run()
  }, { rootMargin }).observe(el)
}

mountHero(saved.adder)
near('limiter', () => mountLimiter(saved.limiter))
near('probe', () => mountProbe(saved.segment))

mountGas()
const chart = document.getElementById('chart')!
chart.classList.add('wait')
near('chart', () => chart.classList.remove('wait'), '-25% 0px')

const code = document.getElementById('code')!
let whole: Record<string, string> = {}
wireTabs(code)
near('code', () => import('./samples.ts').then((m) => (whole = m.FILES)))
code.querySelector('[data-copy]')!.addEventListener('click', (e) => {
  const panel = code.querySelector<HTMLElement>('[role=tabpanel]:not([hidden])')!
  copyText(e.currentTarget as HTMLElement, whole[panel.id.slice(2)] ?? panel.textContent!)
})
