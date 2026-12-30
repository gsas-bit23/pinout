// Maps the real evaluated state of a /play/ circuit to the real-time 3D WebGL stage.
// Models are Blender exports (art/export_play_glb.py) compressed with meshopt in public/models/play/.

import type { PlayCircuitId } from './puzzles.ts'

export const REACTIVE_MODELS: Record<PlayCircuitId, string> = {
  sevenseg: '/models/play/sevenseg.glb',
  adder: '/models/play/adder.glb',
  multiplier: '/models/play/multiplier.glb',
  limiter: '/models/play/limiter.glb',
  counter: '/models/play/counter.glb',
}

export interface ReactiveView {
  /** Active circuit identifier. */
  circuit: PlayCircuitId
  /** Path to the meshopt-compressed GLB model for this circuit. */
  model: string
  /** Stable key of the shown state, exposed on [data-play-frame] for tests and debugging. */
  key: string
  /** Raw evaluated words passed to the 3D scene. */
  inputWord: bigint
  outputWord: bigint | null
  stateWord: bigint
  beat: number
  /** Active input switches on the primary / Side A bank. */
  inputsA: boolean[]
  /** Active input switches on the Side B bank (adder & multiplier). */
  inputsB: boolean[]
  /** Bit-level real output flags driving 3D emitters (segments, sum lanes, product bits, allow/blink). */
  outputBits: boolean[]
  /** Discrete 0..3 intensity tier for multi-bit numeric outputs (adder & multiplier). */
  outputLevel: number
  /** Evaluated seven-segment digit ('0'..'9' | 'blank'), when circuit === 'sevenseg'. */
  digit?: string
  /** Active memory count (0..3 for limiter, 0..2 for counter), for stateful circuits. */
  memorySlots?: number
  /** Whether the limiter gate is closed (memory full at 3). */
  gateClosed?: boolean
  /** Whether the latest limiter pulse was allowed (null before first beat). */
  allowed?: boolean | null
  /** Whether the counter is currently blinking on this beat. */
  blinking?: boolean
}

// Real seven-segment outputs (bits a..g, a = bit 0) of processor 39 circuit #5 for inputs 0..9.
// Inputs 10..15 produce the same pattern as 9, so the shown digit always follows the real output bits.
const SEG_BY_OUTPUT: Record<number, string> = {
  0b0111111: '0',
  0b0000110: '1',
  0b1011011: '2',
  0b1001111: '3',
  0b1100110: '4',
  0b1101101: '5',
  0b1111101: '6',
  0b0000111: '7',
  0b1111111: '8',
  0b1101111: '9',
}

export function sevenSegFrame(output: bigint | null): string {
  if (output === null) return 'blank'
  return SEG_BY_OUTPUT[Number(output & 0x7fn)] ?? 'blank'
}

export function reactiveModel(circuit: PlayCircuitId): string {
  return REACTIVE_MODELS[circuit]
}

function level(value: bigint, max: bigint): number {
  if (value <= 0n) return 0
  const third = max / 3n
  if (value <= third) return 1
  if (value <= third * 2n) return 2
  return 3
}

function bit(word: bigint, b: number): boolean {
  return ((word >> BigInt(b)) & 1n) === 1n
}

function bits(word: bigint | null, count: number, offset = 0): boolean[] {
  const out: boolean[] = []
  for (let i = 0; i < count; i++) {
    out.push(word !== null && bit(word, offset + i))
  }
  return out
}

export function reactiveView(
  circuit: PlayCircuitId,
  inputWord: bigint,
  outputWord: bigint | null,
  stateWord: bigint,
  beat: number,
): ReactiveView {
  const model = REACTIVE_MODELS[circuit]
  switch (circuit) {
    case 'sevenseg': {
      const digit = sevenSegFrame(outputWord)
      const outputBits = bits(outputWord, 7)
      const litCount = outputBits.filter(Boolean).length
      return {
        circuit,
        model,
        key: `sevenseg-${digit}`,
        inputWord,
        outputWord,
        stateWord,
        beat,
        inputsA: bits(inputWord, 4),
        inputsB: [],
        outputBits,
        outputLevel: litCount > 0 ? Math.min(3, Math.ceil(litCount / 2)) : 0,
        digit,
      }
    }
    case 'adder':
    case 'multiplier': {
      const bShift = circuit === 'adder' ? 16 : 8
      const inputsA = bits(inputWord, 4, 0)
      const inputsB = bits(inputWord, 4, bShift)
      const on: string[] = []
      for (let k = 0; k < 4; k++) if (inputsA[k]) on.push(`a${k}`)
      for (let k = 0; k < 4; k++) if (inputsB[k]) on.push(`b${k}`)
      const lvl = outputWord === null ? 0 : level(outputWord, circuit === 'adder' ? 30n : 225n)
      if (lvl > 0) on.push(`out${lvl}`)
      const outputBits = bits(outputWord, circuit === 'adder' ? 5 : 16)
      return {
        circuit,
        model,
        key: `${circuit}-${on.join('.') || 'idle'}`,
        inputWord,
        outputWord,
        stateWord,
        beat,
        inputsA,
        inputsB,
        outputBits,
        outputLevel: lvl,
      }
    }
    case 'limiter': {
      const mem = Math.max(0, Math.min(3, Number(stateWord)))
      const knock = bit(inputWord, 0)
      const reset = bit(inputWord, 1)
      const allowed = outputWord === null ? null : bit(outputWord, 0)
      return {
        circuit,
        model,
        key: `limiter-m${mem}-k${knock ? 1 : 0}-r${reset ? 1 : 0}`,
        inputWord,
        outputWord,
        stateWord,
        beat,
        inputsA: [knock, reset],
        inputsB: [],
        outputBits: [allowed === true],
        outputLevel: allowed ? 3 : 0,
        memorySlots: mem,
        gateClosed: mem >= 3,
        allowed,
      }
    }
    case 'counter': {
      const st = ((Number(stateWord) % 3) + 3) % 3
      const blinking = beat > 0 && outputWord !== null && bit(outputWord, 0)
      return {
        circuit,
        model,
        key: `counter-s${st}-b${blinking ? 1 : 0}`,
        inputWord,
        outputWord,
        stateWord,
        beat,
        inputsA: [],
        inputsB: [],
        outputBits: [blinking],
        outputLevel: blinking ? 3 : 0,
        memorySlots: st,
        blinking,
      }
    }
  }
}
