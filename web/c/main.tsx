import { render } from 'preact'
import { evalOnChain, loadCircuit, makeFastClient, stepOnChain } from '../../src/core/chain.ts'
import { initI18n } from '../i18n.ts'
import { initMotion } from '../motion/reveal.ts'
import { ShareApp } from './ShareApp.tsx'

initI18n()
initMotion()

const client = makeFastClient()
const root = document.getElementById('root')!

render(
  <ShareApp
    load={(p, c) => loadCircuit(client, p, c)}
    verifyEval={(p, c, hex) => evalOnChain(client, p, c, hex)}
    verifyStep={(p, c, s, hex) => stepOnChain(client, p, c, s, hex)}
  />,
  root,
)
