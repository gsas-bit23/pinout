import { evaluate, packBits, unpackBits, type FlatCircuit, type Hex } from '../../src/core/netlist.ts'
import type { Pin, PinProfile } from '../../src/core/profile.ts'
import { circuitKey } from './examples.ts'

export type PinInputValues = Record<string, string | boolean>

export interface PinInputError {
  code: 'empty' | 'negative' | 'not_integer' | 'too_large'
  max?: bigint
  bitWidth: number
}

export type PinErrorMap = Record<string, PinInputError>

export interface DecodedPin {
  name: string
  type: Pin['type']
  bitOffset: number
  bitWidth: number
  value: bigint | boolean
  display: string
}

export type RunResult =
  | {
      ok: true
      inputWord: bigint
      inputHex: Hex
      outputWord: bigint
      outputHex: Hex
      nextStateWord: bigint
      nextStateHex: Hex
      outputs: DecodedPin[]
      nextState: DecodedPin[]
    }
  | {
      ok: false
      errors: PinErrorMap
    }

const PRESET_DEFAULTS: Record<string, PinInputValues> = {
  // Adder16 (processor 39 #13)
  '0xca6fa40e0b548aba9132f3f5050ee4c4c5eb7340#13': { a: '1200', b: '345' },
  // Multiplier8 (processor 39 #12)
  '0xca6fa40e0b548aba9132f3f5050ee4c4c5eb7340#12': { a: '12', b: '11' },
  // Seven-segment decoder (processor 39 #5)
  '0xca6fa40e0b548aba9132f3f5050ee4c4c5eb7340#5': { digit: '3' },
  // Rate limiter (processor 222 #1023)
  '0x60918c204f3c94630d3d793738fc36293c8405d6#1023': { call: true, newWindow: false },
}

export const maxForBits = (bitWidth: number): bigint => (1n << BigInt(bitWidth)) - 1n

export function rangeHint(bitWidth: number): string {
  return bitWidth <= 32 ? `0–${maxForBits(bitWidth).toString()}` : `0–2^${bitWidth}-1`
}

export function defaultTryInputs(profile: PinProfile): PinInputValues {
  const preset = PRESET_DEFAULTS[circuitKey(profile.circuit)] ?? {}
  const out: PinInputValues = {}
  for (const pin of profile.inputs) {
    const pv = preset[pin.name]
    if (pin.type === 'boolean') out[pin.name] = typeof pv === 'boolean' ? pv : false
    else out[pin.name] = typeof pv === 'string' ? pv : '0'
  }
  return out
}

export function reconcileTryInputs(pins: Pin[], prev: PinInputValues): PinInputValues {
  const out: PinInputValues = {}
  for (const pin of pins) {
    const cur = prev[pin.name]
    if (pin.type === 'boolean') out[pin.name] = typeof cur === 'boolean' ? cur : false
    else out[pin.name] = typeof cur === 'string' ? cur : '0'
  }
  return out
}

export function validateAndEncodeInputs(
  pins: Pin[],
  nIn: number,
  raw: PinInputValues,
): { ok: true; word: bigint; hex: Hex } | { ok: false; errors: PinErrorMap } {
  const errors: PinErrorMap = {}
  let word = 0n

  for (const pin of pins) {
    if (pin.type === 'boolean') {
      if (raw[pin.name]) word |= 1n << BigInt(pin.bitOffset)
      continue
    }
    const text = String(raw[pin.name] ?? '').trim()
    if (!text) {
      errors[pin.name] = { code: 'empty', bitWidth: pin.bitWidth }
      continue
    }
    if (/^-\d+$/.test(text)) {
      errors[pin.name] = { code: 'negative', bitWidth: pin.bitWidth }
      continue
    }
    if (!/^\d+$/.test(text)) {
      errors[pin.name] = { code: 'not_integer', bitWidth: pin.bitWidth }
      continue
    }
    const val = BigInt(text)
    const max = maxForBits(pin.bitWidth)
    if (val > max) {
      errors[pin.name] = { code: 'too_large', max, bitWidth: pin.bitWidth }
      continue
    }
    word |= val << BigInt(pin.bitOffset)
  }

  if (Object.keys(errors).length) return { ok: false, errors }
  return { ok: true, word, hex: packBits(word, nIn) }
}

export function decodePins(pins: Pin[], word: bigint): DecodedPin[] {
  return pins.map((pin) => {
    const raw = (word >> BigInt(pin.bitOffset)) & maxForBits(pin.bitWidth)
    const value = pin.type === 'boolean' ? raw === 1n : raw
    return {
      name: pin.name,
      type: pin.type,
      bitOffset: pin.bitOffset,
      bitWidth: pin.bitWidth,
      value,
      display: pin.type === 'boolean' ? String(value) : raw.toString(),
    }
  })
}

export function runOnce(circuit: FlatCircuit, profile: PinProfile, raw: PinInputValues, state = 0n): RunResult {
  const encoded = validateAndEncodeInputs(profile.inputs, circuit.nIn, raw)
  if (!encoded.ok) return { ok: false, errors: encoded.errors }
  const res = evaluate(circuit, encoded.word, state)
  return {
    ok: true,
    inputWord: encoded.word,
    inputHex: encoded.hex,
    outputWord: res.outputs,
    outputHex: packBits(res.outputs, circuit.nOut),
    nextStateWord: res.state,
    nextStateHex: packBits(res.state, circuit.nState),
    outputs: decodePins(profile.outputs, res.outputs),
    nextState: decodePins(profile.state, res.state),
  }
}

export function compareOnChainOutput(returnedHex: Hex, nOut: number, localOutputWord: bigint): { matches: boolean; onChainWord: bigint } {
  const onChainWord = unpackBits(returnedHex, nOut)
  return { matches: onChainWord === localOutputWord, onChainWord }
}
