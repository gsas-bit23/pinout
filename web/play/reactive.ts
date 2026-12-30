// Maps the real evaluated state of a /play/ circuit to the 3D still frames shown in the chip panel.
// Frames are Blender renders (art/render_play_reactive.py) in the approved silver/titanium look.

import type { PlayCircuitId } from './puzzles.ts'

export interface ReactiveView {
  /** Bottom frame, always shown. */
  base: string
  /** Frames laid over the base with a lighten blend (only brighter lit parts show through). */
  overlays: string[]
  /** Stable key of the shown state, for tests and debugging. */
  key: string
}

const P = '/media/play/'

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

export function reactiveView(
  circuit: PlayCircuitId,
  inputWord: bigint,
  outputWord: bigint | null,
  stateWord: bigint,
  beat: number,
): ReactiveView {
  switch (circuit) {
    case 'sevenseg': {
      const f = sevenSegFrame(outputWord)
      return { base: `${P}sevenseg-${f}.webp`, overlays: [], key: `sevenseg-${f}` }
    }
    case 'adder':
    case 'multiplier': {
      const bShift = circuit === 'adder' ? 16 : 8
      const overlays: string[] = []
      const on: string[] = []
      for (let k = 0; k < 4; k++) {
        if (bit(inputWord, k)) {
          overlays.push(`${P}${circuit}-a${k}.webp`)
          on.push(`a${k}`)
        }
      }
      for (let k = 0; k < 4; k++) {
        if (bit(inputWord, bShift + k)) {
          overlays.push(`${P}${circuit}-b${k}.webp`)
          on.push(`b${k}`)
        }
      }
      const lvl = outputWord === null ? 0 : level(outputWord, circuit === 'adder' ? 30n : 225n)
      if (lvl > 0) {
        overlays.push(`${P}${circuit}-out${lvl}.webp`)
        on.push(`out${lvl}`)
      }
      return { base: `${P}${circuit}-base.webp`, overlays, key: `${circuit}-${on.join('.') || 'idle'}` }
    }
    case 'limiter': {
      const mem = Math.max(0, Math.min(3, Number(stateWord)))
      const knock = bit(inputWord, 0) ? 1 : 0
      const reset = bit(inputWord, 1) ? 1 : 0
      const f = `m${mem}-k${knock}-r${reset}`
      return { base: `${P}limiter-${f}.webp`, overlays: [], key: `limiter-${f}` }
    }
    case 'counter': {
      const st = ((Number(stateWord) % 3) + 3) % 3
      const blink = beat > 0 && outputWord !== null && bit(outputWord, 0) ? 1 : 0
      const f = `s${st}-b${blink}`
      return { base: `${P}counter-${f}.webp`, overlays: [], key: `counter-${f}` }
    }
  }
}

/** Every frame a circuit can show, so they can be fetched once and switches react instantly. */
export function reactiveFrames(circuit: PlayCircuitId): string[] {
  const out: string[] = []
  if (circuit === 'sevenseg') {
    for (const n of ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'blank']) out.push(`${P}sevenseg-${n}.webp`)
  } else if (circuit === 'adder' || circuit === 'multiplier') {
    out.push(`${P}${circuit}-base.webp`)
    for (const s of ['a', 'b']) for (let k = 0; k < 4; k++) out.push(`${P}${circuit}-${s}${k}.webp`)
    for (let l = 1; l <= 3; l++) out.push(`${P}${circuit}-out${l}.webp`)
  } else if (circuit === 'limiter') {
    for (let m = 0; m < 4; m++) for (const k of [0, 1]) for (const r of [0, 1]) out.push(`${P}limiter-m${m}-k${k}-r${r}.webp`)
  } else {
    for (let s = 0; s < 3; s++) for (const b of [0, 1]) out.push(`${P}counter-s${s}-b${b}.webp`)
  }
  return out
}
