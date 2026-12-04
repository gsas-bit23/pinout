// Saves the netlists the landing page draws, read from X Layer mainnet (read-only).
// test/live.test.ts checks they still match the chain.
import { writeFileSync } from 'node:fs'
import { build } from 'esbuild'

const { outputFiles } = await build({ entryPoints: ['src/core/chain.ts'], bundle: true, format: 'esm', platform: 'node', write: false })
const { loadCircuit, makeClient } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`)
const out = {}
for (const [name, processor, id] of [['adder', '39', '13'], ['segment', '39', '5'], ['limiter', '222', '1023']]) {
  const { netlist, flat } = await loadCircuit(makeClient(), processor, id)
  out[name] = { processor, id, nIn: flat.nIn, nOut: flat.nOut, netlist }
}
writeFileSync('data/netlists.json', JSON.stringify(out, null, 1) + '\n')
