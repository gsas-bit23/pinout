// Draws a circuit's real gates and wires, and lets a new signal travel through them level by level.
import { signals, type FlatCircuit } from '../src/core/netlist.ts'

interface Layout {
  /** Position of every node: u along the signal's path, v across it. Both 0 to 1. */
  u: Float32Array
  v: Float32Array
}

const spread = (n: number, i: number) => (i + 0.5) / n

export function layout(c: FlatCircuit): Layout {
  const first = 2 + c.nIn
  const total = first + c.gates.length
  const level = new Uint32Array(total)
  let depth = 1
  c.gates.forEach((g, k) => {
    level[first + k] = g.op === 'NAND' ? 1 + Math.max(level[g.a]!, level[g.b]!) : 1
    depth = Math.max(depth, level[first + k]!)
  })
  const u = new Float32Array(total)
  const v = new Float32Array(total).fill(0.5)
  for (let i = 0; i < c.nIn; i++) v[2 + i] = spread(c.nIn, i)
  const rows: number[][] = Array.from({ length: depth + 1 }, () => [])
  for (let k = first; k < total; k++) rows[level[k]!]!.push(k)

  const pitch = 0.96 / Math.max(...rows.map((r) => r.length))
  rows.forEach((row, l) => {
    const want = new Map(
      row.map((k) => {
        const g = c.gates[k - first]!
        return [k, g.op === 'NAND' ? (v[g.a]! + v[g.b]!) / 2 : (g.state + 0.5) / (c.nState || 1)]
      }),
    )
    row.sort((a, b) => want.get(a)! - want.get(b)!)
    // Stay near the sources, but never closer together than the row allows.
    const gap = pitch
    let at = -1
    for (const k of row) v[k] = at = Math.max(want.get(k)!, at + gap)
    let limit = 0.985
    for (const k of [...row].reverse()) {
      v[k] = Math.min(v[k]!, limit)
      limit = v[k]! - gap
      u[k] = (l - 0.25 + 0.3 * ((k * 7) % 5) / 4) / (depth + 0.6)
    }
  })
  return { u, v }
}

export interface Die {
  /** Shows the circuit for these inputs. Resolves once the last gate has settled. */
  set(inputs: bigint, state?: bigint, ms?: number): Promise<void>
  /** No power: every gate dark until the next set(). */
  off(): void
}

const OFF = '#2c5a4b'
const ON = '#efc25a'

/** `flow` is the direction signals travel: down for pins on top and bottom, right for pins on the sides. */
export function createDie(canvas: HTMLCanvasElement, c: FlatCircuit, flow: 'down' | 'right'): Die {
  const { u, v } = layout(c)
  const ctx = canvas.getContext?.('2d')
  const first = 2 + c.nIn
  const wires = c.gates.length <= 3000
  let now = signals(c, 0n)
  let before = now
  let front = 2
  let run = 0

  function draw() {
    if (!ctx) return
    const ratio = Math.min(devicePixelRatio || 1, 2)
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio)
      canvas.height = Math.round(h * ratio)
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, w, h)
    const down = flow === 'down'
    const along = down ? h : w
    const across = down ? w : h
    const lit = (k: number) => (u[k]! <= front ? now[k] : before[k]) === 1
    const route = (path: Path2D, a: number, v1: number, u1: number, jog: number) => {
      const [p0, q0, p1, q1] = [u[a]! * along, v[a]! * across, u1 * along, v1 * across]
      const turn = p0 + (p1 - p0) * jog
      const pts = [[p0, q0], [turn, q0], [turn, q1], [p1, q1]] as const
      pts.forEach(([p, q], i) => path[i ? 'lineTo' : 'moveTo'](down ? q : p, down ? p : q))
    }
    const line = { off: new Path2D(), on: new Path2D() }
    const gate = { off: new Path2D(), on: new Path2D() }
    const size = Math.max(1.6, Math.min(4.5, Math.sqrt((w * h) / c.gates.length) / 5))
    c.gates.forEach((g, i) => {
      const k = first + i
      if (wires && g.op === 'NAND')
        for (const a of g.a === g.b ? [g.a] : [g.a, g.b]) if (a > 1) route(lit(a) ? line.on : line.off, a, v[k]!, u[k]!, 0.35 + 0.1 * (i % 5))
      const [x, y] = down ? [v[k]! * w, u[k]! * h] : [u[k]! * w, v[k]! * h]
      gate[lit(k) ? 'on' : 'off'].rect(x - size / 2, y - size / 2, size, size)
    })
    if (wires) c.outputs.forEach((k, i) => route(lit(k) ? line.on : line.off, k, spread(c.nOut, i), 1, 0.5 + 0.4 * spread(c.nOut, i)))
    ctx.lineWidth = 1
    for (const s of ['off', 'on'] as const) {
      ctx.strokeStyle = ctx.fillStyle = s === 'on' ? ON : OFF
      ctx.globalAlpha = s === 'on' ? 0.5 : 0.75
      ctx.stroke(line[s])
      ctx.globalAlpha = 1
      ctx.fill(gate[s])
    }
  }

  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(draw).observe(canvas)
  return {
    off() {
      run++
      now = new Uint8Array(now.length)
      front = 2
      draw()
    },
    set(inputs, state = 0n, ms = 600) {
      before = now
      now = signals(c, inputs, state)
      const mine = ++run
      const still = !ctx || !ms || matchMedia('(prefers-reduced-motion: reduce)').matches
      if (still) {
        front = 2
        draw()
        return Promise.resolve()
      }
      return new Promise((done) => {
        let start = 0
        const frame = (t: number) => {
          if (mine !== run) return done()
          start ||= t
          front = (t - start) / ms
          if (front >= 1) front = 2
          draw()
          if (front < 1) requestAnimationFrame(frame)
          else done()
        }
        requestAnimationFrame(frame)
      })
    },
  }
}
