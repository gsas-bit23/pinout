// Serves the Solidity compiler from our own origin. It is only downloaded when someone measures a custom circuit.
import { copyFileSync, mkdirSync } from 'node:fs'
mkdirSync('public/solc', { recursive: true })
copyFileSync('node_modules/solc/soljson.js', 'public/solc/soljson.js')
