#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import {
  callExample, decodeNetlist, defaultProfile, flatten, generate, harnessSource, loadCircuit, makeClient, measureGas,
  parseProfile, solcBytecode, solcJson, validateProfile, CHAIN_ID, type FlatCircuit, type PinProfile,
} from '../core/index.ts'

const HELP = `pinout: typed Solidity for TapeOut circuits on X Layer

  pinout inspect <processor> <circuitId>
  pinout gen     <processor> <circuitId> [--profile pins.json] [--name Adder] [--out ./pinout-gen]
  pinout gen     --netlist circuit.json --profile pins.json [--out ./pinout-gen]
  pinout gas     <processor> <circuitId> [--profile pins.json]

  <processor>   processor number (12) or its 0x circuits address
  --profile     pin names and types; without it, pins get default names
  --netlist     local file { "nIn", "nOut", "netlist": "0x..." } for a circuit that is not taped out yet
  --import      path the generated test imports the library from
  --rpc         X Layer RPC URL (default https://rpc.xlayer.tech)

Read-only: Pinout never signs or sends a transaction.`

async function main() {
  const { values: o, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      profile: { type: 'string' }, name: { type: 'string' }, out: { type: 'string', default: './pinout-gen' },
      netlist: { type: 'string' }, import: { type: 'string' }, rpc: { type: 'string' }, help: { type: 'boolean', short: 'h' },
    },
  })
  const [command, processor, id] = positionals
  if (o.help || !command) return console.log(HELP)
  if (!['inspect', 'gen', 'gas'].includes(command)) throw new Error(`Unknown command "${command}". Run pinout --help`)

  const client = makeClient(o.rpc)
  let flat: FlatCircuit
  let where = { chainId: CHAIN_ID, processor: '0x0000000000000000000000000000000000000000', circuitId: '0' }
  if (o.netlist) {
    const file = JSON.parse(readFileSync(o.netlist, 'utf8'))
    flat = flatten(decodeNetlist(file.netlist, file.nIn, file.nOut))
  } else {
    if (!processor || !id) throw new Error(`Usage: pinout ${command} <processor> <circuitId>`)
    const live = await loadCircuit(client, processor, id)
    flat = live.flat
    where = { chainId: CHAIN_ID, processor: live.processor, circuitId: live.circuitId.toString() }
  }

  let profile: PinProfile
  if (o.profile) {
    profile = parseProfile(readFileSync(o.profile, 'utf8'))
    if (o.netlist) profile.circuit = { ...profile.circuit, circuitId: '0' }
    else if (profile.circuit.processor.toLowerCase() !== where.processor.toLowerCase() || profile.circuit.circuitId !== where.circuitId)
      throw new Error(`${o.profile} describes circuit #${profile.circuit.circuitId} on ${profile.circuit.processor}, not the one you asked for`)
  } else profile = defaultProfile(`Circuit${where.circuitId}`, where, flat)
  if (o.name) profile.name = o.name
  const issues = validateProfile(profile, flat)
  if (issues.length) throw new Error(issues.map((i) => i.message).join('\n'))

  if (command === 'inspect') {
    const { nand, latch, ref } = flat.counts
    console.log(`Processor  ${where.processor}
Circuit    #${where.circuitId}
Pins       ${flat.nIn} in, ${flat.nOut} out, ${flat.nState} state
Gates      ${nand} NAND, ${latch} LATCH${ref ? `, ${ref} REF (expanded)` : ''}
Solidity   ${callExample(flat, profile)}`)
  } else if (command === 'gen') {
    const g = generate(flat, profile, { testImport: o.import })
    mkdirSync(o.out!, { recursive: true })
    const write = (name: string, text: string) => {
      writeFileSync(join(o.out!, name), text)
      console.log('wrote', join(o.out!, name))
    }
    write(`${g.libraryName}.sol`, g.library)
    write(`${g.libraryName}.t.sol`, g.test)
    write('pins.json', g.profile)
    write('README.md', g.readme)
    if (g.compiledUnavailable) console.warn(g.compiledUnavailable)
    else console.log("Compiled mode copies the circuit's logic. Check you have the right to reuse it.")
  } else {
    if (o.netlist) throw new Error('pinout gas needs a live circuit')
    const solc = (await import('solc')).default
    const h = harnessSource(flat, profile)
    const r = await measureGas(client, flat, solcBytecode(solc.compile(solcJson(h)), h.contract))
    console.log(`Live       ${r.liveGas.toLocaleString('en')} gas`)
    if (r.compiledGas)
      console.log(`Compiled   ${r.compiledGas.toLocaleString('en')} gas (${(r.liveGas / r.compiledGas).toFixed(1)}x less)
Agreement  ${r.matches} of ${r.samples} sampled inputs`)
  }
}

main().catch((e) => {
  console.error(`Error: ${e.shortMessage ?? e.message}`)
  process.exitCode = 1
})
