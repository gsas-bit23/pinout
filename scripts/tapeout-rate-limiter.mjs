// Mints 24 NAND and 2 LATCH on processor 222 and tapes out the rate limiter.
// Dry run:  node scripts/tapeout-rate-limiter.mjs
// For real: CONFIRM_MAINNET=yes PINOUT_WALLET=/path/to/wallet.env node scripts/tapeout-rate-limiter.mjs --broadcast
import { mkdirSync, writeFileSync } from 'node:fs'
import { parseEventLogs } from 'viem'
import { broadcasting, checkCosts, circuitsAbi, client, LATCH, NAND, okb, PROCESSOR, record, RECORD, TRANSISTORS, transistorsAbi, waitOk, walletAddress, walletClient } from './mainnet.mjs'
import { dryRun, tapeoutPlan } from './plan.mjs'

const live = broadcasting()
const costs = await checkCosts()
console.log(`Gas price ${costs.gasPrice} wei. Simulating the full plan on X Layer state:`)
await dryRun(walletAddress(), costs)

if (!live) console.log('\nDRY RUN. Nothing was sent.')
else {
  if (record().circuitId) throw new Error(`Already taped out as #${record().circuitId}. Remove deployments/xlayer.json to tape out another.`)
  const wallet = await walletClient()
  const from = wallet.account.address
  // Only mint what is missing, so a run that stopped halfway can continue without paying twice.
  const held = {}
  for (const id of [NAND, LATCH]) held[id] = await client.readContract({ address: TRANSISTORS, abi: transistorsAbi, functionName: 'balanceOf', args: [from, id] })
  const plan = tapeoutPlan(costs, held)
  const need = plan.reduce((s, c) => s + c.value, 0n) + 2_000_000n * costs.gas.maxFeePerGas
  const balance = await client.getBalance({ address: from })
  if (balance < need) throw new Error(`${from} holds ${okb(balance)} and needs about ${okb(need)}. Nothing was sent.`)

  let receipt
  for (const { label, to, value, data } of plan) {
    console.log(label)
    const gas = ((await client.estimateGas({ account: from, to, value, data })) * 12n) / 10n
    receipt = await waitOk(await wallet.sendTransaction({ to, value, data, gas, ...costs.gas }))
  }
  // nextId() returns the last id on this processor, so trust only the event.
  const [event] = parseEventLogs({ abi: circuitsAbi, eventName: 'TapedOut', logs: receipt.logs.filter((l) => l.address.toLowerCase() === PROCESSOR.toLowerCase()) })
  mkdirSync(new URL('.', RECORD), { recursive: true })
  writeFileSync(RECORD, JSON.stringify({ processor: PROCESSOR, circuitId: String(event.args.id), tapeoutTx: receipt.transactionHash }, null, 2) + '\n')
  console.log(`Taped out as circuit #${event.args.id}`)
}
