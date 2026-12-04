import { render } from 'preact'
import { loadCircuit, makeClient } from '../../src/core/chain.ts'
import { App } from './App.tsx'
import { measure } from './measure.ts'

const client = makeClient()
const q = new URLSearchParams(location.search)
render(
  <App
    load={(p, c) => loadCircuit(client, p, c)}
    measure={(c, profile, onStage) => measure(client, c, profile, onStage)}
    initial={q.get('p') && q.get('c') ? { processor: q.get('p')!, circuitId: q.get('c')! } : undefined}
  />,
  document.getElementById('root')!,
)
