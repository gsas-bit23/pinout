// Deploys RateLimitedVault for the taped-out rate limiter.
// Dry run:  node scripts/deploy-example.mjs
// For real: CONFIRM_MAINNET=yes PINOUT_WALLET=/path/to/wallet.env node scripts/deploy-example.mjs --broadcast
import { writeFileSync } from 'node:fs'
import { broadcasting, checkCosts, client, compileVault, okb, record, RECORD, vaultData, waitOk, walletAddress, walletClient } from './mainnet.mjs'
import { dryRun } from './plan.mjs'

const live = broadcasting()
const costs = await checkCosts()
const saved = record()

if (!saved.circuitId) {
  if (live) throw new Error('Tape out the rate limiter first. Nothing was sent.')
  console.log('The rate limiter is not taped out yet, so this simulates the tape-out and then the deployment:')
  await dryRun(walletAddress(), costs)
} else {
  const data = vaultData(compileVault(), BigInt(saved.circuitId))
  const gas = await client.estimateGas({ account: walletAddress(), data, stateOverride: live ? undefined : [{ address: walletAddress(), balance: 10n ** 18n }] })
  console.log(`Deploy RateLimitedVault for circuit #${saved.circuitId}: gas ${gas} = ${okb(gas * costs.gasPrice)}`)
  if (live) {
    if (saved.vault) throw new Error(`Already deployed at ${saved.vault}. Nothing was sent.`)
    const wallet = await walletClient()
    const receipt = await waitOk(await wallet.sendTransaction({ data, gas: (gas * 12n) / 10n, ...costs.gas }))
    writeFileSync(RECORD, JSON.stringify({ ...saved, vault: receipt.contractAddress, vaultTx: receipt.transactionHash }, null, 2) + '\n')
    console.log(`Deployed at ${receipt.contractAddress}`)
  }
}
if (!live) console.log('\nDRY RUN. Nothing was sent.')
