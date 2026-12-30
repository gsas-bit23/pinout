import { render } from 'preact'
import { evalOnChain, loadCircuit, makeFastClient, ownerOfCircuit, stepOnChain } from '../../src/core/chain.ts'
import { initI18n } from '../i18n.ts'
import { initMotion } from '../motion/reveal.ts'
import { CheckApp } from './CheckApp.tsx'

initI18n()
initMotion()

const client = makeFastClient()
const root = document.getElementById('root')!

render(
  <CheckApp
    load={(p, c) => loadCircuit(client, p, c)}
    verifyEval={(p, c, hex) => evalOnChain(client, p, c, hex)}
    verifyStep={(p, c, s, hex) => stepOnChain(client, p, c, s, hex)}
    ownerOf={(p, c) => ownerOfCircuit(client, p, c)}
  />,
  root,
)
