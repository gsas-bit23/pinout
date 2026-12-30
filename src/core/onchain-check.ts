// Read-only on-chain execution check: compares X Layer eval/step replies against local TAP-02 evaluation.
import type { Address } from 'viem'
import { evaluate, packBits, unpackBits, type FlatCircuit, type Hex } from './netlist.ts'

export interface CheckVectorResult {
  inputHex: Hex
  stateHex?: Hex
  localOutHex: Hex
  chainOutHex?: Hex
  localNextStateHex?: Hex
  chainNextStateHex?: Hex
  matches: boolean
}

export interface OnChainCheckReport {
  status: 'ok' | 'mismatch' | 'error'
  stateful: boolean
  matched: number
  total: number
  checks: CheckVectorResult[]
  error?: string
}

function alternatingPattern(bits: number, startWithOne: boolean): bigint {
  let v = 0n
  for (let i = 0; i < bits; i++) {
    if ((i % 2 === 0) === startWithOne) v |= 1n << BigInt(i)
  }
  return v
}

/** Deterministic small test vectors for combinational checks (0, all-ones, alternating patterns). */
export function combinationalVectors(nIn: number): bigint[] {
  if (nIn <= 0) return [0n]
  const allOnes = (1n << BigInt(nIn)) - 1n
  const candidates = [
    0n,
    allOnes,
    alternatingPattern(nIn, true),
    alternatingPattern(nIn, false),
  ]
  const out: bigint[] = []
  const seen = new Set<bigint>()
  for (const v of candidates) {
    if (!seen.has(v)) {
      seen.add(v)
      out.push(v)
    }
  }
  return out
}

/** Deterministic short beat sequence for stateful circuits (4 beats from state 0). */
export function statefulInputSequence(nIn: number, beats = 4): bigint[] {
  if (nIn <= 0) return Array.from({ length: beats }, () => 0n)
  const allOnes = (1n << BigInt(nIn)) - 1n
  const base = [0n, allOnes, alternatingPattern(nIn, true), alternatingPattern(nIn, false)]
  return Array.from({ length: beats }, (_, i) => base[i % base.length]!)
}

export interface OnChainRunners {
  evalOnChain: (processor: Address, circuitId: bigint, inputsHex: Hex) => Promise<Hex>
  stepOnChain: (processor: Address, circuitId: bigint, stateHex: Hex, inputsHex: Hex) => Promise<{ newState: Hex; outputs: Hex }>
}

/**
 * Runs a small set of deterministic read-only on-chain checks and compares each reply
 * with the local TAP-02 evaluation of the circuit's real netlist.
 */
export async function runOnChainCheck(
  processor: Address,
  circuitId: bigint,
  flat: FlatCircuit,
  runners: OnChainRunners,
): Promise<OnChainCheckReport> {
  const stateful = flat.nState > 0
  const checks: CheckVectorResult[] = []

  try {
    if (!stateful) {
      const vectors = combinationalVectors(flat.nIn)
      for (const inp of vectors) {
        const inputHex = packBits(inp, flat.nIn)
        const local = evaluate(flat, inp, 0n)
        const localOutHex = packBits(local.outputs, flat.nOut)
        const chainOutHex = await runners.evalOnChain(processor, circuitId, inputHex)
        const matches = unpackBits(chainOutHex, flat.nOut) === local.outputs
        checks.push({ inputHex, localOutHex, chainOutHex, matches })
      }
    } else {
      const seq = statefulInputSequence(flat.nIn, 4)
      let state = 0n
      for (const inp of seq) {
        const inputHex = packBits(inp, flat.nIn)
        const stateHex = packBits(state, flat.nState)
        const local = evaluate(flat, inp, state)
        const localOutHex = packBits(local.outputs, flat.nOut)
        const localNextStateHex = packBits(local.state, flat.nState)
        const reply = await runners.stepOnChain(processor, circuitId, stateHex, inputHex)
        const outMatch = unpackBits(reply.outputs, flat.nOut) === local.outputs
        const stateMatch = unpackBits(reply.newState, flat.nState) === local.state
        checks.push({
          inputHex,
          stateHex,
          localOutHex,
          chainOutHex: reply.outputs,
          localNextStateHex,
          chainNextStateHex: reply.newState,
          matches: outMatch && stateMatch,
        })
        state = local.state
      }
    }
  } catch (e) {
    const msg = (e as { shortMessage?: string }).shortMessage ?? (e as Error).message ?? String(e)
    return {
      status: 'error',
      stateful,
      matched: checks.filter((c) => c.matches).length,
      total: checks.length,
      checks,
      error: msg,
    }
  }

  const matched = checks.filter((c) => c.matches).length
  return {
    status: matched === checks.length ? 'ok' : 'mismatch',
    stateful,
    matched,
    total: checks.length,
    checks,
  }
}
