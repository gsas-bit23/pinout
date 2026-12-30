// Builds data/compare-set.json by reading real TapeOut circuits from X Layer mainnet at one pinned block.
// Read-only: sends no transactions and requires no wallet or API key.
import { writeFileSync } from 'node:fs'
import { build } from 'esbuild'
import { getBlockNumber } from 'viem/actions'

const { outputFiles } = await build({
  entryPoints: ['src/core/index.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
})
const core = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`)
const {
  CHAIN_ID,
  computeBehaviorFingerprint,
  hexToBytes,
  loadCircuit,
  makeClient,
  netlistHashOf,
  ownerOfCircuit,
  resolveProcessor,
} = core

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i))

// Curated real circuits on X Layer:
// - Pinout examples: 39 #13 (adder), 39 #5 (sevenseg), 39 #12 (multiplier), 222 #1023 (rate limiter), 0 #4 (counter), 12 #5, 29 #6
// - Real duplicate families: proc 0 #4..#15 + #59, proc 12 #1-#3/#9-#10/#11-#12, proc 29 #1-#2/#4-#5, proc 222 #1..#15 + #59
// - REF circuits: proc 12 #7, proc 41 #16
const TARGETS = [
  ...range(4, 15).map((c) => ['0', c]),
  ['0', '59'],
  ...['1', '2', '3', '5', '7', '9', '10', '11', '12'].map((c) => ['12', c]),
  ...['1', '2', '4', '5', '6'].map((c) => ['29', c]),
  ...['5', '12', '13'].map((c) => ['39', c]),
  ['41', '16'],
  ...range(1, 15).map((c) => ['222', c]),
  ['222', '59'],
  ['222', '1023'],
]

const client = makeClient()
const block = await getBlockNumber(client)
console.log(`Reading ${TARGETS.length} circuits from X Layer mainnet at block ${block}...`)

// Resolve each processor address once at the pinned block.
const processors = {}
for (const [p] of TARGETS) {
  if (!processors[p]) {
    processors[p] = await resolveProcessor(client, p, block)
    console.log(`  Processor ${p} -> ${processors[p]}`)
  }
}

const entries = []
for (const [p, c] of TARGETS) {
  const live = await loadCircuit(client, processors[p], c, block)
  const netlistHash = netlistHashOf(live.netlist)
  const bytes = hexToBytes(live.netlist).length
  const behaviorHash = computeBehaviorFingerprint(live.flat)
  entries.push({
    p,
    c,
    h: netlistHash,
    b: bytes,
    in: live.flat.nIn,
    out: live.flat.nOut,
    st: live.flat.nState,
    f: behaviorHash,
  })
  const refsNote = live.directRefs?.length ? ` [${live.directRefs.length} direct REF]` : ''
  console.log(
    `  proc ${p} #${c}: ${live.flat.nIn} in -> ${live.flat.nOut} out, ${live.flat.nState} state, ${bytes} B, hash=${netlistHash.slice(0, 10)}…, behavior=${behaviorHash ? behaviorHash.slice(0, 10) + '…' : 'not_done'}${refsNote}`,
  )
}

// Sanity check ERC-721 ownerOf on one circuit
const sampleOwner = await ownerOfCircuit(client, processors['39'], 13n)
console.log(`Sample ownerOf(39 #13): ${sampleOwner ?? 'unavailable'}`)

const payload = {
  chainId: CHAIN_ID,
  block: Number(block),
  processors,
  entries,
}

const json = JSON.stringify(payload) + '\n'
writeFileSync('data/compare-set.json', json)
console.log(`Wrote data/compare-set.json (${entries.length} entries, ${Buffer.byteLength(json)} bytes, block ${block})`)
