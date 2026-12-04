// Creates a wallet file once. Prints the address only. Usage: node scripts/new-wallet.mjs <path outside the repo>
import { existsSync, writeFileSync } from 'node:fs'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'

const path = process.argv[2]
if (!path) throw new Error('Give a path outside the repository')
if (existsSync(path)) throw new Error(`${path} already exists; not touching it`)
const key = generatePrivateKey()
const { address } = privateKeyToAccount(key)
writeFileSync(path, `PRIVATE_KEY=${key}\nADDRESS=${address}\n`, { mode: 0o600, flag: 'wx' })
console.log(address)
