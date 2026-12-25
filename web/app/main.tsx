import { render } from 'preact'
import { evalOnChain, loadCircuit, makeClient } from '../../src/core/chain.ts'
import { initI18n } from '../i18n.ts'
import { App } from './App.tsx'
import { measure } from './measure.ts'

initI18n()

const client = makeClient()
const q = new URLSearchParams(location.search)
render(
  <App
    load={(p, c) => loadCircuit(client, p, c)}
    measure={(c, profile, onStage) => measure(client, c, profile, onStage)}
    verify={(p, c, hex) => evalOnChain(client, p, c, hex)}
    initial={q.get('p') && q.get('c') ? { processor: q.get('p')!, circuitId: q.get('c')! } : undefined}
  />,
  document.getElementById('root')!,
)
