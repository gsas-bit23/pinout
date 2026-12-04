// TAP-02 netlist decoding, flattening and evaluation.
// Spec: https://github.com/TapeOutProtocol/TAPs/blob/HEAD/TAPs/TAP-02.md

export type Hex = `0x${string}`

export type Element =
  | { op: 'NAND'; a: number; b: number }
  | { op: 'LATCH'; d: number }
  | { op: 'REF'; cpu: Hex; id: bigint; ins: number[]; nOuts: number }

export interface Circuit {
  nIn: number
  nOut: number
  elements: Element[]
}

/** Resolves a REF target. Keyed by `refKey(cpu, id)`. */
export type RefMap = Map<string, Circuit>
export const refKey = (cpu: string, id: bigint | number) => `${cpu.toLowerCase()}#${id}`

export class NetlistError extends Error {
  override name = 'NetlistError'
}

export const MAX_PINS = 65_536
/** Guards against a short netlist that expands into a huge one through REF (TAP-02 section 7). */
export const MAX_FLAT_GATES = 50_000
export const MAX_REF_DEPTH = 16

export function hexToBytes(hex: string): Uint8Array {
  const h = hex.replace(/^0x/, '')
  if (h.length % 2 || /[^0-9a-f]/i.test(h)) throw new NetlistError('Not a valid hex byte string')
  const out = new Uint8Array(h.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(2 * i, 2 * i + 2), 16)
  return out
}

export const bytesToHex = (b: Uint8Array): Hex =>
  `0x${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`

export function decodeNetlist(netlist: string | Uint8Array, nIn: number, nOut: number): Circuit {
  const b = typeof netlist === 'string' ? hexToBytes(netlist) : netlist
  if (nOut < 1) throw new NetlistError('no outputs')
  if (nIn < 0 || nIn > MAX_PINS || nOut > MAX_PINS) throw new NetlistError('too many pins')

  const need = (end: number) => {
    if (end > b.length) throw new NetlistError('truncated record')
  }
  const u24 = (p: number) => (b[p]! << 16) | (b[p + 1]! << 8) | b[p + 2]!
  const elements: Element[] = []
  let signals = 2 + nIn

  for (let p = 0; p < b.length; ) {
    const op = b[p]
    const back = (s: number) => {
      if (s >= signals) throw new NetlistError(`${op === 2 ? 'REF' : 'NAND'}: future signal`)
      return s
    }
    if (op === 0) {
      need(p + 7)
      elements.push({ op: 'NAND', a: back(u24(p + 1)), b: back(u24(p + 4)) })
      signals += 1
      p += 7
    } else if (op === 1) {
      need(p + 4)
      elements.push({ op: 'LATCH', d: u24(p + 1) })
      signals += 1
      p += 4
    } else if (op === 2) {
      need(p + 31)
      const nIns = b[p + 29]!
      const nOuts = b[p + 30]!
      need(p + 31 + 3 * nIns)
      const cpu = bytesToHex(b.slice(p + 1, p + 21))
      const id = BigInt(bytesToHex(b.slice(p + 21, p + 29)))
      const ins = Array.from({ length: nIns }, (_, i) => back(u24(p + 31 + 3 * i)))
      elements.push({ op: 'REF', cpu, id, ins, nOuts })
      signals += nOuts
      p += 31 + 3 * nIns
    } else throw new NetlistError('bad opcode')
  }
  if (2 + nIn + nOut > signals) throw new NetlistError('too few signals for outputs')
  for (const e of elements)
    if (e.op === 'LATCH' && e.d >= signals) throw new NetlistError('LATCH d out of range')
  return { nIn, nOut, elements }
}

/** Distinct REF targets used directly by a circuit. */
export function refsOf(c: Circuit): { cpu: Hex; id: bigint }[] {
  const seen = new Map<string, { cpu: Hex; id: bigint }>()
  for (const e of c.elements) if (e.op === 'REF') seen.set(refKey(e.cpu, e.id), { cpu: e.cpu, id: e.id })
  return [...seen.values()]
}

/**
 * A circuit with every REF expanded in place. Node numbering:
 * 0 and 1 are constants, 2..2+nIn-1 the inputs, then one node per gate.
 */
export interface FlatCircuit {
  nIn: number
  nOut: number
  nState: number
  gates: ({ op: 'NAND'; a: number; b: number } | { op: 'LATCH'; state: number })[]
  /** latchD[i] is the node whose value becomes state bit i. */
  latchD: number[]
  outputs: number[]
  counts: { nand: number; latch: number; ref: number }
}

export function flatten(top: Circuit, refs: RefMap = new Map()): FlatCircuit {
  const gates: FlatCircuit['gates'] = []
  const latchD: number[] = []
  const counts = { nand: 0, latch: 0, ref: 0 }
  const first = 2 + top.nIn

  const inline = (c: Circuit, inputs: number[], depth: number): number[] => {
    if (depth > MAX_REF_DEPTH) throw new NetlistError(`REF nesting deeper than ${MAX_REF_DEPTH}`)
    const sig = [0, 1, ...inputs]
    const latches: { state: number; d: number }[] = []
    for (const e of c.elements) {
      if (gates.length >= MAX_FLAT_GATES) throw new NetlistError(`more than ${MAX_FLAT_GATES} gates`)
      if (e.op === 'NAND') {
        sig.push(first + gates.length)
        gates.push({ op: 'NAND', a: sig[e.a]!, b: sig[e.b]! })
        counts.nand++
      } else if (e.op === 'LATCH') {
        const state = latchD.length
        latchD.push(0)
        latches.push({ state, d: e.d })
        sig.push(first + gates.length)
        gates.push({ op: 'LATCH', state })
        counts.latch++
      } else {
        const sub = refs.get(refKey(e.cpu, e.id))
        if (!sub) throw new NetlistError(`REF target ${refKey(e.cpu, e.id)} was not loaded`)
        if (sub.nIn !== e.ins.length || sub.nOut !== e.nOuts) throw new NetlistError('REF: pin mismatch')
        counts.ref++
        for (const s of inline(sub, e.ins.map((i) => sig[i]!), depth + 1)) sig.push(s)
      }
    }
    for (const l of latches) latchD[l.state] = sig[l.d]!
    return sig.slice(sig.length - c.nOut)
  }

  const outputs = inline(top, Array.from({ length: top.nIn }, (_, i) => 2 + i), 0)
  return { nIn: top.nIn, nOut: top.nOut, nState: latchD.length, gates, latchD, outputs, counts }
}

/** Value of every node (constants, inputs, then gates) for one beat. */
export function signals(c: FlatCircuit, inputs: bigint, state = 0n): Uint8Array {
  const s = new Uint8Array(2 + c.nIn + c.gates.length)
  s[1] = 1
  for (let i = 0; i < c.nIn; i++) s[2 + i] = Number((inputs >> BigInt(i)) & 1n)
  let k = 2 + c.nIn
  for (const g of c.gates)
    s[k++] = g.op === 'NAND' ? 1 - (s[g.a]! & s[g.b]!) : Number((state >> BigInt(g.state)) & 1n)
  return s
}

/** One beat. Vectors are integers whose bit i is pin i, which is TAP-02's LSB-first packing. */
export function evaluate(c: FlatCircuit, inputs: bigint, state = 0n): { outputs: bigint; state: bigint } {
  const s = signals(c, inputs, state)
  const gather = (nodes: number[]) => nodes.reduce((v, n, i) => (s[n] ? v | (1n << BigInt(i)) : v), 0n)
  return { outputs: gather(c.outputs), state: gather(c.latchD) }
}

/** Integer to exactly ceil(bits / 8) bytes, least significant byte first. */
export function packBits(value: bigint, bits: number): Hex {
  if (value < 0n || value >> BigInt(bits)) throw new RangeError(`${value} does not fit in ${bits} bits`)
  const out = new Uint8Array(Math.ceil(bits / 8))
  for (let i = 0; i < out.length; i++) out[i] = Number((value >> BigInt(8 * i)) & 255n)
  return bytesToHex(out)
}

/** Lenient, like the contracts: missing bytes read as 0, extra bits are ignored. */
export function unpackBits(bytes: string, bits: number): bigint {
  const b = hexToBytes(bytes)
  let v = 0n
  for (let i = 0; i < Math.min(b.length, Math.ceil(bits / 8)); i++) v |= BigInt(b[i]!) << BigInt(8 * i)
  return v & ((1n << BigInt(bits)) - 1n)
}
