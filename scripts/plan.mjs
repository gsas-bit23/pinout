// Builds the tape-out plan (mint NAND, mint LATCH, tape out) and prints what it would cost.
import { encodeFunctionData } from 'viem'
import { circuit, circuitsAbi, COUNTS, intrinsicGas, LATCH, NAND, okb, PROCESSOR, simulate, TRANSISTORS, transistorsAbi, compileVault, vaultData } from './mainnet.mjs'

export function tapeoutPlan(costs, held = {}) {
  const mint = (id) => {
    const amount = COUNTS[id] - (held[id] ?? 0n)
    return amount > 0n && {
      label: `Mint ${amount} ${id === NAND ? 'NAND' : 'LATCH'}`,
      to: TRANSISTORS,
      value: costs.mintPrice * amount + costs.protocolFee,
      data: encodeFunctionData({ abi: transistorsAbi, functionName: 'mint', args: [id, amount] }),
    }
  }
  return [
    mint(NAND),
    mint(LATCH),
    {
      label: 'Tape out the rate limiter',
      to: PROCESSOR,
      value: costs.tapeoutFee,
      data: encodeFunctionData({ abi: circuitsAbi, functionName: 'tapeout', args: [circuit.netlist, circuit.nIn, circuit.nOut] }),
    },
  ].filter(Boolean)
}

/** Simulates a full run from zero, so it works before anything exists on chain. */
export async function dryRun(from, costs) {
  const calls = tapeoutPlan(costs)
  const [results, , vaultGas] = await simulate(from, calls.map(({ to, value, data }) => ({ to, value, data })))
  const rows = calls.map((c, i) => ({ ...c, gas: results[i].gas + intrinsicGas(c.data) }))
  const id = BigInt(results.at(-1).ret)
  const creation = vaultData(compileVault(), id)
  rows.push({ label: 'Deploy RateLimitedVault', value: 0n, gas: vaultGas + intrinsicGas(creation, true) })
  let total = 0n
  for (const r of rows) {
    const fee = r.gas * costs.gasPrice
    total += r.value + fee
    console.log(`  ${r.label.padEnd(28)} value ${okb(r.value)}   gas ~${String(r.gas).padStart(8)} = ${okb(fee)}`)
  }
  console.log(`  ${'Total'.padEnd(28)} ${okb(total)}`)
  console.log(`  Expected circuit id: #${id} if nobody tapes out first (the real id comes from the TapedOut event)`)
  return { id, total }
}
