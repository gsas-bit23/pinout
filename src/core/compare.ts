// Circuit copy & same-function comparison against a pinned snapshot of X Layer circuits.
import { keccak256, type Address } from 'viem'
import type { FlatCircuit, Hex } from './netlist.ts'

/** Exhaustive truth-table / single-beat transition-table limit: 2^16 = 65,536 combinations. */
export const MAX_EXHAUSTIVE_BITS = 16

export interface CompareEntry {
  /** Processor number (e.g. "39") if known. */
  processor?: string
  /** Processor contract address (0x...). */
  address: Address
  /** Circuit id on that processor. */
  circuitId: string
  /** keccak256 of raw netlist bytes. */
  netlistHash: Hex
  /** Raw netlist byte length. */
  bytes: number
  nIn: number
  nOut: number
  nState: number
  /** keccak256 of exhaustive truth/transition table when nIn + nState <= 16, else null. */
  behaviorHash: Hex | null
}

/** Compact on-disk format used by data/compare-set.json. */
export interface CompareSetFile {
  chainId: number
  block: number
  processors: Record<string, Address>
  entries: {
    p: string
    c: string
    h: Hex
    b: number
    in: number
    out: number
    st: number
    f: Hex | null
  }[]
}

export interface CompareSet {
  chainId: number
  block: number
  entries: CompareEntry[]
}

export function expandCompareSet(file: CompareSetFile): CompareSet {
  return {
    chainId: file.chainId,
    block: file.block,
    entries: file.entries.map((e) => ({
      processor: e.p,
      address: file.processors[e.p]!,
      circuitId: e.c,
      netlistHash: e.h,
      bytes: e.b,
      nIn: e.in,
      nOut: e.out,
      nState: e.st,
      behaviorHash: e.f,
    })),
  }
}

export function canCheckBehaviorExhaustively(shape: { nIn: number; nState: number }): boolean {
  return shape.nIn + shape.nState <= MAX_EXHAUSTIVE_BITS
}

export function netlistHashOf(netlist: Hex): Hex {
  return keccak256(netlist)
}

/**
 * Computes a deterministic behaviour fingerprint for a flattened circuit:
 * - Combinational (nState == 0, nIn <= 16): keccak256 of header + full truth table (2^nIn outputs, LSB-first).
 * - Stateful (nState > 0, nIn + nState <= 16): keccak256 of header + full single-beat transition table
 *   for every (state, inputs) combination (2^(nState + nIn) rows of (outputs || nextState), LSB-first).
 * Returns null if nIn + nState > 16.
 */
export function computeBehaviorFingerprint(flat: FlatCircuit): Hex | null {
  if (!canCheckBehaviorExhaustively(flat)) return null

  const { nIn, nOut, nState, gates, outputs, latchD } = flat
  const totalIn = 1 << nIn
  const totalState = 1 << nState
  const outBytes = Math.ceil(nOut / 8)
  const stateBytes = Math.ceil(nState / 8)
  const rowBytes = outBytes + stateBytes

  // 13-byte domain header: version (1) + u32 BE (nIn, nOut, nState)
  const headerLen = 13
  const buf = new Uint8Array(headerLen + totalState * totalIn * rowBytes)
  const view = new DataView(buf.buffer)
  buf[0] = 1
  view.setUint32(1, nIn)
  view.setUint32(5, nOut)
  view.setUint32(9, nState)

  const sig = new Uint8Array(2 + nIn + gates.length)
  sig[0] = 0
  sig[1] = 1

  const gateCount = gates.length
  // Pre-unpack gate arrays for fast inner loop without object property polymorphism
  const gOp = new Uint8Array(gateCount)
  const gA = new Int32Array(gateCount)
  const gB = new Int32Array(gateCount)
  for (let i = 0; i < gateCount; i++) {
    const g = gates[i]!
    if (g.op === 'NAND') {
      gOp[i] = 0
      gA[i] = g.a
      gB[i] = g.b
    } else {
      gOp[i] = 1
      gA[i] = g.state
    }
  }

  let offset = headerLen
  for (let st = 0; st < totalState; st++) {
    for (let inp = 0; inp < totalIn; inp++) {
      for (let i = 0; i < nIn; i++) sig[2 + i] = (inp >>> i) & 1
      let k = 2 + nIn
      for (let g = 0; g < gateCount; g++) {
        sig[k++] = gOp[g] === 0 ? 1 - (sig[gA[g]!]! & sig[gB[g]!]!) : (st >>> gA[g]!) & 1
      }
      for (let j = 0; j < nOut; j++) {
        if (sig[outputs[j]!]!) buf[offset + (j >>> 3)]! |= 1 << (j & 7)
      }
      offset += outBytes
      for (let j = 0; j < nState; j++) {
        if (sig[latchD[j]!]!) buf[offset + (j >>> 3)]! |= 1 << (j & 7)
      }
      offset += stateBytes
    }
  }

  return keccak256(buf)
}

export interface CompareTarget {
  processor: Address
  circuitId: bigint
  netlist: Hex
  flat: FlatCircuit
}

export interface CopyMatch {
  processor?: string
  address: Address
  circuitId: string
}

export type CopyReportKind = 'exact_copy' | 'same_function' | 'no_match' | 'not_done'

export interface CopyReport {
  kind: CopyReportKind
  exactMatches: CopyMatch[]
  sameFunctionMatches: CopyMatch[]
  sameFunctionChecked: boolean
  comparedCount: number
  block: number
  netlistHash: Hex
  behaviorHash: Hex | null
}

/**
 * Compares a live circuit against the pinned comparison set.
 * - Always excludes the circuit itself (same address & circuitId).
 * - Exact copy requires identical netlist hash AND identical (nIn, nOut, nState).
 * - Same-function match requires different netlist hash, identical (nIn, nOut, nState),
 *   and identical exhaustive behaviour fingerprint (only when nIn + nState <= 16).
 */
export function compareAgainstSet(target: CompareTarget, set: CompareSet): CopyReport {
  const selfAddr = target.processor.toLowerCase()
  const selfId = target.circuitId
  const netlistHash = netlistHashOf(target.netlist)
  const { nIn, nOut, nState } = target.flat

  const others = set.entries.filter(
    (e) => !(e.address.toLowerCase() === selfAddr && BigInt(e.circuitId) === selfId),
  )

  const exactMatches: CopyMatch[] = []
  const functionalCandidates: CompareEntry[] = []

  for (const e of others) {
    if (e.nIn !== nIn || e.nOut !== nOut || e.nState !== nState) continue
    if (e.netlistHash.toLowerCase() === netlistHash.toLowerCase()) {
      exactMatches.push({ processor: e.processor, address: e.address, circuitId: e.circuitId })
    } else if (e.behaviorHash !== null) {
      functionalCandidates.push(e)
    }
  }

  const exhaustiveAllowed = canCheckBehaviorExhaustively(target.flat)
  let behaviorHash: Hex | null = null
  const sameFunctionMatches: CopyMatch[] = []

  if (exhaustiveAllowed && functionalCandidates.length > 0) {
    behaviorHash = computeBehaviorFingerprint(target.flat)
    if (behaviorHash) {
      for (const e of functionalCandidates) {
        if (e.behaviorHash && e.behaviorHash.toLowerCase() === behaviorHash.toLowerCase()) {
          sameFunctionMatches.push({ processor: e.processor, address: e.address, circuitId: e.circuitId })
        }
      }
    }
  }

  let kind: CopyReportKind
  if (exactMatches.length > 0) {
    kind = 'exact_copy'
  } else if (sameFunctionMatches.length > 0) {
    kind = 'same_function'
  } else if (!exhaustiveAllowed) {
    kind = 'not_done'
  } else {
    kind = 'no_match'
  }

  return {
    kind,
    exactMatches,
    sameFunctionMatches,
    sameFunctionChecked: exhaustiveAllowed,
    comparedCount: others.length,
    block: set.block,
    netlistHash,
    behaviorHash,
  }
}
