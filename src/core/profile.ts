// Pin profiles: names and types for a circuit's raw bits.
// Shape follows TAPs issue #44: https://github.com/TapeOutProtocol/TAPs/issues/44

export type PinType = 'boolean' | 'uint'

export interface Pin {
  name: string
  bitOffset: number
  bitWidth: number
  type: PinType
}

export interface PinProfile {
  name: string
  /** circuitId "0" means the circuit is not taped out yet. */
  circuit: { chainId: number; processor: string; circuitId: string }
  inputs: Pin[]
  outputs: Pin[]
  /** Optional names for latch bits. The state word itself is always available. */
  state: Pin[]
}

export interface Shape {
  nIn: number
  nOut: number
  nState: number
}

export const MAX_WORD = 256

const RESERVED = new Set(
  `abstract address after alias anonymous apply as assembly auto bool break byte bytes calldata case catch constant
  constructor continue contract copyof default define delete do else emit enum error event external fallback false
  fixed final for from function global hex if immutable implements import in indexed inline int interface internal is let
  library macro mapping match memory modifier mutable new null of override partial payable pragma private promise
  public pure receive reference relocatable return returns revert sealed sizeof static storage string struct super
  supports switch this throw transient true try type typedef typeof ufixed uint unchecked unicode using var view
  virtual while days ether gwei hours minutes seconds weeks wei years`.split(/\s+/),
)

export function identifierProblem(name: string): string | null {
  if (!/^[A-Za-z_][A-Za-z0-9_]{0,39}$/.test(name))
    return 'use letters, numbers and underscores, starting with a letter (40 characters at most)'
  if (RESERVED.has(name) || /^(u?int|bytes)\d+$/.test(name) || /^u?fixed(\d+x\d+)?$/.test(name))
    return 'is a reserved Solidity word'
  return null
}

export interface ProfileIssue {
  where: 'name' | 'inputs' | 'outputs' | 'state'
  index: number
  message: string
}

export function validateProfile(p: PinProfile, shape: Shape): ProfileIssue[] {
  const issues: ProfileIssue[] = []
  const nameIssue = identifierProblem(p.name)
  if (nameIssue) issues.push({ where: 'name', index: -1, message: `Library name: ${nameIssue}` })

  const group = (where: 'inputs' | 'outputs' | 'state', bits: number) => {
    const names = new Set<string>()
    const owner: (string | undefined)[] = []
    p[where].forEach((pin, index) => {
      const bad = (message: string) => issues.push({ where, index, message: `${pin.name || 'Unnamed pin'}: ${message}` })
      const id = identifierProblem(pin.name)
      if (id) bad(id)
      if (names.has(pin.name)) bad('name is used twice')
      names.add(pin.name)
      if (!Number.isInteger(pin.bitOffset) || !Number.isInteger(pin.bitWidth) || pin.bitOffset < 0 || pin.bitWidth < 1)
        return bad('bit range is not valid')
      if (pin.bitWidth > MAX_WORD) return bad(`is wider than ${MAX_WORD} bits`)
      if (pin.type === 'boolean' && pin.bitWidth !== 1) bad('a boolean is exactly 1 bit wide')
      if (pin.bitOffset + pin.bitWidth > bits) return bad(`goes past the last bit (${bits - 1})`)
      for (let b = pin.bitOffset; b < pin.bitOffset + pin.bitWidth; b++) {
        if (owner[b] !== undefined) return bad(`overlaps ${owner[b]} at bit ${b}`)
        owner[b] = pin.name
      }
    })
  }
  group('inputs', shape.nIn)
  group('outputs', shape.nOut)
  group('state', shape.nState)
  if (!p.outputs.length) issues.push({ where: 'outputs', index: -1, message: 'Name at least one output' })
  return issues
}

/** One boolean per pin for small circuits, one wide number otherwise. */
export function defaultPins(bits: number, prefix: string, word: string): Pin[] {
  if (bits === 0) return []
  if (bits <= 8)
    return Array.from({ length: bits }, (_, i) => ({ name: `${prefix}${i}`, bitOffset: i, bitWidth: 1, type: 'boolean' as const }))
  return [{ name: word, bitOffset: 0, bitWidth: Math.min(bits, MAX_WORD), type: 'uint' }]
}

export function defaultProfile(name: string, circuit: PinProfile['circuit'], shape: Shape): PinProfile {
  return {
    name,
    circuit,
    inputs: defaultPins(shape.nIn, 'in', 'data'),
    outputs: defaultPins(shape.nOut, 'out', 'result'),
    state: [],
  }
}

/** Parses untrusted JSON. Accepts the nested `circuit` of issue #44 or the same fields at the top level. */
export function parseProfile(json: string): PinProfile {
  let raw: any
  try {
    raw = JSON.parse(json)
  } catch {
    throw new Error('Pin profile is not valid JSON')
  }
  if (!raw || typeof raw !== 'object') throw new Error('Pin profile must be a JSON object')
  const c = raw.circuit ?? raw
  const processor = String(c.processor ?? '')
  const circuitId = String(c.circuitId ?? '0')
  if (!/^0x[0-9a-fA-F]{40}$/.test(processor)) throw new Error('Pin profile: processor must be a 0x address')
  if (!/^\d{1,20}$/.test(circuitId)) throw new Error('Pin profile: circuitId must be a whole number')
  if (Number(c.chainId ?? 196) !== 196) throw new Error('Pin profile is for another chain. Pinout supports X Layer (196)')

  const pins = (key: string): Pin[] => {
    const list = raw[key] ?? []
    if (!Array.isArray(list)) throw new Error(`Pin profile: ${key} must be a list`)
    return list.map((p: any) => {
      const bitWidth = Number(p?.bitWidth ?? 1)
      const t = String(p?.type ?? (bitWidth === 1 ? 'boolean' : 'uint'))
      if (!/^(bool(ean)?|uint\d*)$/.test(t)) throw new Error(`Pin profile: type "${t}" is not supported (use boolean or uint)`)
      return { name: String(p?.name ?? ''), bitOffset: Number(p?.bitOffset), bitWidth, type: t.startsWith('bool') ? 'boolean' : 'uint' }
    })
  }
  return {
    name: String(raw.name ?? 'Circuit'),
    circuit: { chainId: 196, processor, circuitId },
    inputs: pins('inputs'),
    outputs: pins('outputs'),
    state: pins('state'),
  }
}

export const profileToJson = (p: PinProfile) => JSON.stringify(p, null, 2) + '\n'
