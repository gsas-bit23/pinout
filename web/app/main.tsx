import { render } from 'preact'
import { evalOnChain, loadCircuit, makeClient } from '../../src/core/chain.ts'
import { initI18n } from '../i18n.ts'
import { initMotion } from '../motion/reveal.ts'
import { App } from './App.tsx'
import { measure } from './measure.ts'

initI18n()
initMotion()

const root = document.getElementById('root')!
const emptyStage = document.querySelector<HTMLElement>('.app-empty-stage')

const syncEmptyStage = () => {
  if (!emptyStage) return
  emptyStage.hidden = !!root.querySelector('#pins, .reading')
}

if (emptyStage) {
  new MutationObserver(syncEmptyStage).observe(root, { childList: true, subtree: true })
  emptyStage.addEventListener('click', (e) => {
    const card = (e.target as Element | null)?.closest<HTMLAnchorElement>('[data-example-index]')
    if (!card) return
    const idx = Number(card.dataset.exampleIndex)
    const btn = root.querySelectorAll<HTMLButtonElement>('.examples button')[idx]
    if (btn && !btn.disabled) {
      e.preventDefault()
      btn.click()
    }
  })
}

const client = makeClient()
const q = new URLSearchParams(location.search)
render(
  <App
    load={(p, c) => loadCircuit(client, p, c)}
    measure={(c, profile, onStage) => measure(client, c, profile, onStage)}
    verify={(p, c, hex) => evalOnChain(client, p, c, hex)}
    initial={
      q.get('p') && q.get('c')
        ? { processor: q.get('p')!, circuitId: q.get('c')!, encodedPins: q.get('n') ?? undefined }
        : undefined
    }
  />,
  root,
)
syncEmptyStage()
