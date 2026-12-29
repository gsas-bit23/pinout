import { render } from 'preact'
import { loadCircuit, makeClient } from '../../src/core/chain.ts'
import { initI18n } from '../i18n.ts'
import { initMotion } from '../motion/reveal.ts'
import { PlayApp } from './PlayApp.tsx'

initI18n()
initMotion()

const client = makeClient()
const root = document.getElementById('root')!

render(<PlayApp load={(p, c) => loadCircuit(client, p, c)} />, root)
