// Compact, strictly validated URL encoding for shareable Pinout circuit links.
// Format: /c/?p=<processor>&c=<circuitId>&n=v1~<Name>~<inputs>~<outputs>[~<state>]
// Every character in `n` is RFC 3986 unreserved ([A-Za-z0-9_~.-]) so links stay short without percent-encoding.
import { identifierProblem, MAX_WORD, validateProfile, type Pin, type PinProfile, type Shape } from './profile.ts'

export const MAX_SHARE_PARAM_LEN = 2048
export const MAX_SHARE_PINS_PER_GROUP = MAX_WORD

export type ShareErrorCode =
  | 'missing_processor'
  | 'missing_circuit'
  | 'bad_processor'
  | 'bad_circuit'
  | 'pins_too_long'
  | 'pins_malformed'
  | 'pins_invalid'

export class ShareLinkError extends Error {
  override name = 'ShareLinkError'
  readonly code: ShareErrorCode
  constructor(code: ShareErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

export interface DecodedPinSpec {
  name: string
  inputs: Pin[]
  outputs: Pin[]
  state: Pin[]
}

export type ParsedShareQuery =
  | { kind: 'empty' }
  | { kind: 'ok'; processor: string; circuitId: string; pins: DecodedPinSpec | null }
  | { kind: 'error'; code: ShareErrorCode; message: string }

const PROC_NUM_RE = /^\d{1,9}$/
const PROC_ADDR_RE = /^0x[0-9a-fA-F]{40}$/
const CIRCUIT_ID_RE = /^\d{1,20}$/
const SAFE_PARAM_RE = /^[A-Za-z0-9_~.-]+$/
const PIN_TOKEN_RE = /^([A-Za-z_][A-Za-z0-9_]{0,39})\.(\d{1,4})\.(b|(\d{1,3})u)$/

export function isValidProcessorParam(p: string): boolean {
  const s = p.trim()
  return PROC_NUM_RE.test(s) || PROC_ADDR_RE.test(s)
}

export function isValidCircuitIdParam(c: string): boolean {
  return CIRCUIT_ID_RE.test(c.trim())
}

function encodePinList(pins: Pin[]): string {
  return pins
    .map((p) => (p.type === 'boolean' ? `${p.name}.${p.bitOffset}.b` : `${p.name}.${p.bitOffset}.${p.bitWidth}u`))
    .join('-')
}

/** Encodes a validated PinProfile's names/layout into a short URL-safe `n` query parameter. */
export function encodePinParam(profile: Pick<PinProfile, 'name' | 'inputs' | 'outputs' | 'state'>): string {
  const parts = ['v1', profile.name, encodePinList(profile.inputs), encodePinList(profile.outputs)]
  if (profile.state.length > 0) parts.push(encodePinList(profile.state))
  const encoded = parts.join('~')
  if (encoded.length > MAX_SHARE_PARAM_LEN) {
    throw new ShareLinkError('pins_too_long', `Encoded pin list is too long for a link (${encoded.length} > ${MAX_SHARE_PARAM_LEN} characters)`)
  }
  return encoded
}

function decodePinList(raw: string, groupLabel: string): Pin[] {
  if (raw === '') return []
  const tokens = raw.split('-')
  if (tokens.length > MAX_SHARE_PINS_PER_GROUP) {
    throw new ShareLinkError('pins_too_long', `Too many ${groupLabel} pins in link (max ${MAX_SHARE_PINS_PER_GROUP})`)
  }
  const pins: Pin[] = []
  const seenNames = new Set<string>()
  const usedBits = new Set<number>()

  for (const tok of tokens) {
    const m = PIN_TOKEN_RE.exec(tok)
    if (!m) {
      throw new ShareLinkError('pins_malformed', `Malformed ${groupLabel} pin entry in link`)
    }
    const name = m[1]!
    const idProblem = identifierProblem(name)
    if (idProblem) {
      throw new ShareLinkError('pins_invalid', `Invalid ${groupLabel} pin name in link: ${idProblem}`)
    }
    if (seenNames.has(name)) {
      throw new ShareLinkError('pins_invalid', `Duplicate ${groupLabel} pin name "${name}" in link`)
    }
    seenNames.add(name)

    const bitOffset = Number(m[2]!)
    if (!Number.isInteger(bitOffset) || bitOffset < 0 || bitOffset >= MAX_WORD) {
      throw new ShareLinkError('pins_invalid', `Pin "${name}" has an out-of-range bit offset`)
    }

    const isBool = m[3] === 'b'
    const bitWidth = isBool ? 1 : Number(m[4]!)
    if (!Number.isInteger(bitWidth) || bitWidth < 1 || bitWidth > MAX_WORD) {
      throw new ShareLinkError('pins_invalid', `Pin "${name}" has an invalid bit width`)
    }
    if (bitOffset + bitWidth > MAX_WORD) {
      throw new ShareLinkError('pins_invalid', `Pin "${name}" exceeds the ${MAX_WORD}-bit limit`)
    }

    for (let b = bitOffset; b < bitOffset + bitWidth; b++) {
      if (usedBits.has(b)) {
        throw new ShareLinkError('pins_invalid', `Pin "${name}" overlaps another pin at bit ${b}`)
      }
      usedBits.add(b)
    }

    pins.push({
      name,
      bitOffset,
      bitWidth,
      type: isBool ? 'boolean' : 'uint',
    })
  }
  return pins
}

/** Strictly parses and validates an untrusted `n` query parameter. Never trusts input. */
export function decodePinParam(raw: string): DecodedPinSpec {
  if (typeof raw !== 'string' || raw.length === 0) {
    throw new ShareLinkError('pins_malformed', 'Pin parameter is empty')
  }
  if (raw.length > MAX_SHARE_PARAM_LEN) {
    throw new ShareLinkError('pins_too_long', `Pin link data is too large (max ${MAX_SHARE_PARAM_LEN} characters)`)
  }
  if (!SAFE_PARAM_RE.test(raw)) {
    throw new ShareLinkError('pins_malformed', 'Pin link contains unsupported characters')
  }
  const sections = raw.split('~')
  if (sections.length !== 4 && sections.length !== 5) {
    throw new ShareLinkError('pins_malformed', 'Pin link format is not recognized')
  }
  const [version, name, rawIn, rawOut, rawState = ''] = sections
  if (version !== 'v1') {
    throw new ShareLinkError('pins_malformed', 'Unsupported pin link version')
  }
  const nameErr = identifierProblem(name!)
  if (nameErr) {
    throw new ShareLinkError('pins_invalid', `Circuit name in link is invalid: ${nameErr}`)
  }

  const inputs = decodePinList(rawIn!, 'input')
  const outputs = decodePinList(rawOut!, 'output')
  const state = decodePinList(rawState, 'state')
  if (outputs.length === 0) {
    throw new ShareLinkError('pins_invalid', 'Link must define at least one output pin')
  }

  return { name: name!, inputs, outputs, state }
}

/** Parses and validates `?p=...&c=...&n=...` from a URL query string. */
export function parseShareQuery(search: string): ParsedShareQuery {
  const q = new URLSearchParams(search)
  const rawP = q.get('p')
  const rawC = q.get('c')
  const rawN = q.get('n')

  if (rawP === null && rawC === null && rawN === null) {
    return { kind: 'empty' }
  }
  if (!rawP || !rawP.trim()) {
    return { kind: 'error', code: 'missing_processor', message: 'Link is missing a processor number or 0x address.' }
  }
  const processor = rawP.trim()
  if (!isValidProcessorParam(processor)) {
    return { kind: 'error', code: 'bad_processor', message: 'Processor in link must be a number (like 39) or a 0x address.' }
  }
  if (!rawC || !rawC.trim()) {
    return { kind: 'error', code: 'missing_circuit', message: 'Link is missing a circuit id.' }
  }
  const circuitId = rawC.trim()
  if (!isValidCircuitIdParam(circuitId)) {
    return { kind: 'error', code: 'bad_circuit', message: 'Circuit id in link must be a whole number.' }
  }

  let pins: DecodedPinSpec | null = null
  if (rawN !== null && rawN !== '') {
    try {
      pins = decodePinParam(rawN)
    } catch (e) {
      if (e instanceof ShareLinkError) return { kind: 'error', code: e.code, message: e.message }
      return { kind: 'error', code: 'pins_malformed', message: 'Pin names in this link could not be read.' }
    }
  }

  return { kind: 'ok', processor, circuitId, pins }
}

/** Checks decoded link pins against the actual loaded circuit shape (pin counts & overlaps). */
export function bindDecodedPins(
  decoded: DecodedPinSpec,
  circuit: PinProfile['circuit'],
  shape: Shape,
): { ok: true; profile: PinProfile } | { ok: false; message: string } {
  const profile: PinProfile = {
    name: decoded.name,
    circuit,
    inputs: decoded.inputs,
    outputs: decoded.outputs,
    state: decoded.state,
  }
  const issues = validateProfile(profile, shape)
  if (issues.length > 0) {
    return { ok: false, message: issues[0]!.message }
  }
  return { ok: true, profile }
}

export function buildCircuitPath(
  basePath: '/c/' | '/app/' | '/check/',
  opts: {
    processor: string
    circuitId: string | bigint
    profile?: Pick<PinProfile, 'name' | 'inputs' | 'outputs' | 'state'> | null
    lang?: 'en' | 'zh'
  },
): string {
  const params = new URLSearchParams()
  params.set('p', opts.processor.trim())
  params.set('c', String(opts.circuitId).trim())
  if (opts.profile) {
    try {
      params.set('n', encodePinParam(opts.profile))
    } catch {
      // If profile exceeds max URL length, fall back to sharing processor + circuitId only.
    }
  }
  if (opts.lang === 'zh') params.set('lang', 'zh')
  // Keep RFC 3986 unreserved `~` literal instead of %7E so shared links stay short and readable.
  return `${basePath}?${params.toString().replaceAll('%7E', '~')}`
}

export function buildShareUrl(opts: {
  origin?: string
  processor: string
  circuitId: string | bigint
  profile?: Pick<PinProfile, 'name' | 'inputs' | 'outputs' | 'state'> | null
  lang?: 'en' | 'zh'
}): string {
  const path = buildCircuitPath('/c/', opts)
  return opts.origin ? `${opts.origin.replace(/\/$/, '')}${path}` : path
}
