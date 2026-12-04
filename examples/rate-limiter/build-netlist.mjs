// Builds the rate limiter circuit: 3 calls per window, 24 NAND + 2 LATCH.
// Run: node examples/rate-limiter/build-netlist.mjs
import { writeFileSync } from 'node:fs'

const nIn = 2 // call, newWindow
const records = []
const signal = () => 1 + nIn + records.length
const NAND = (a, b) => (records.push([0, a, b]), signal())
const LATCH = () => (records.push([1, 0]), signal())
const NOT = (a) => NAND(a, a)
const AND = (a, b) => NOT(NAND(a, b))
const XOR = (a, b) => {
  const n = NAND(a, b)
  return NAND(NAND(a, n), NAND(b, n))
}

const call = 2
const newWindow = 3
const q0 = LATCH() // calls used in this window, 2 bits
const q1 = LATCH()

const sameWindow = NOT(newWindow)
const c0 = AND(q0, sameWindow) // a new window clears the count
const c1 = AND(q1, sameWindow)
const full = AND(c0, c1)
const allow = AND(call, NOT(full))
const d0 = XOR(c0, allow) // count + allow
const d1 = XOR(c1, AND(c0, allow))
records[0][1] = d0
records[1][1] = d1

// Outputs are the last 3 signals: allow, then remaining = 3 - count
const notAllow = NOT(allow)
NOT(notAllow)
NOT(d0)
NOT(d1)

const u24 = (n) => n.toString(16).padStart(6, '0')
const netlist = '0x' + records.map(([op, ...sig]) => `0${op}${sig.map(u24).join('')}`).join('')
writeFileSync(new URL('./netlist.json', import.meta.url), JSON.stringify({ nIn, nOut: 3, netlist }, null, 2) + '\n')
console.log(`${records.length} records written`)
