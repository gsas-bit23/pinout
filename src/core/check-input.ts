// Strict parsing and validation for /check/ inputs (pasted links or "processor, circuit" pairs).
import {
  isValidCircuitIdParam,
  isValidProcessorParam,
  parseShareQuery,
  type DecodedPinSpec,
  type ShareErrorCode,
} from './share.ts'

export const MAX_PASTE_LEN = 3072

export type CheckInputErrorCode =
  | 'empty'
  | 'too_long'
  | 'unknown_url'
  | 'unrecognized'
  | ShareErrorCode

export type ParsedCheckInput =
  | { kind: 'ok'; processor: string; circuitId: string; pins: DecodedPinSpec | null }
  | { kind: 'error'; code: CheckInputErrorCode; message: string }

const KNOWN_HOSTS = new Set(['pinout-one.vercel.app', 'pinout.vercel.app', 'localhost', '127.0.0.1'])
const PINOUT_ROUTE_RE = /^\/(c|app|check)\/?$/

function isAllowedHost(hostname: string, currentHost?: string): boolean {
  const h = hostname.toLowerCase()
  if (KNOWN_HOSTS.has(h)) return true
  if (currentHost && h === currentHost.toLowerCase()) return true
  return false
}

/**
 * Parses a pasted string:
 * - Pinout link: `/c/?p=..&c=..(&n=..)`, `/app/?p=..&c=..`, `/check/?p=..&c=..` (relative or full URL)
 * - Pair: `"39, 13"`, `"39 13"`, `"39 #13"`, `"0x... 13"`, `"0x..., 13"`
 * Never guesses unknown third-party URLs.
 */
export function parseCheckPaste(raw: string, opts?: { currentHost?: string }): ParsedCheckInput {
  if (typeof raw !== 'string') {
    return { kind: 'error', code: 'empty', message: 'Paste a Pinout link or enter a processor and circuit id.' }
  }
  const text = raw.trim()
  if (!text) {
    return { kind: 'error', code: 'empty', message: 'Paste a Pinout link or enter a processor and circuit id.' }
  }
  if (text.length > MAX_PASTE_LEN) {
    return { kind: 'error', code: 'too_long', message: `Pasted text is too long (max ${MAX_PASTE_LEN} characters).` }
  }

  // Full URL (http/https) or other URL scheme (e.g. javascript:, ftp:)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(text)) {
    let url: URL
    try {
      url = new URL(text)
    } catch {
      return {
        kind: 'error',
        code: 'unknown_url',
        message: 'Could not read that link. Enter the processor number (or 0x address) and circuit id instead.',
      }
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return {
        kind: 'error',
        code: 'unknown_url',
        message: 'Only Pinout links are supported here. Enter the processor number (or 0x address) and circuit id instead.',
      }
    }
    if (!isAllowedHost(url.hostname, opts?.currentHost) || !PINOUT_ROUTE_RE.test(url.pathname)) {
      return {
        kind: 'error',
        code: 'unknown_url',
        message: 'We cannot verify links from other sites. Enter the processor number (or 0x address) and circuit id instead.',
      }
    }
    const parsed = parseShareQuery(url.search)
    if (parsed.kind === 'ok') return parsed
    if (parsed.kind === 'empty') {
      return {
        kind: 'error',
        code: 'missing_processor',
        message: 'This Pinout link does not specify a processor and circuit id.',
      }
    }
    return parsed
  }

  // Relative Pinout path: /c/?p=... or /app/?p=... or /check/?p=...
  if (/^\/?(c|app|check)\/?\?/i.test(text)) {
    const normalized = text.startsWith('/') ? text : `/${text}`
    let url: URL
    try {
      url = new URL(normalized, 'https://pinout-one.vercel.app')
    } catch {
      return { kind: 'error', code: 'unrecognized', message: 'Enter a processor number (or 0x address) and circuit id.' }
    }
    if (!PINOUT_ROUTE_RE.test(url.pathname)) {
      return { kind: 'error', code: 'unknown_url', message: 'We cannot verify that link format. Enter processor and circuit id instead.' }
    }
    const parsed = parseShareQuery(url.search)
    if (parsed.kind === 'ok') return parsed
    if (parsed.kind === 'empty') {
      return { kind: 'error', code: 'missing_processor', message: 'This Pinout link does not specify a processor and circuit id.' }
    }
    return parsed
  }

  // Looks like a bare domain URL (e.g. "oklink.com/..." or "example.com/item/5")
  if (/^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+\//.test(text)) {
    return {
      kind: 'error',
      code: 'unknown_url',
      message: 'We cannot verify links from other sites. Enter the processor number (or 0x address) and circuit id instead.',
    }
  }

  // Pair: "processor, circuit" or "processor circuit" (optional # before circuit id)
  const parts = text.split(/[\s,]+/).filter(Boolean)
  if (parts.length === 2) {
    const proc = parts[0]!
    const cid = parts[1]!.startsWith('#') ? parts[1]!.slice(1) : parts[1]!
    if (!isValidProcessorParam(proc)) {
      return { kind: 'error', code: 'bad_processor', message: 'Processor must be a number (like 39) or a 0x address.' }
    }
    if (!isValidCircuitIdParam(cid)) {
      return { kind: 'error', code: 'bad_circuit', message: 'Circuit id must be a whole number.' }
    }
    return { kind: 'ok', processor: proc, circuitId: cid, pins: null }
  }

  return {
    kind: 'error',
    code: 'unrecognized',
    message: 'Enter a processor number (or 0x address) and circuit id, or paste a Pinout link.',
  }
}

/** Strict validation for the two-field processor + circuit id form. */
export function validateCheckFields(processor: string, circuitId: string): ParsedCheckInput {
  const p = processor.trim()
  const c = circuitId.trim()
  if (!p) {
    return { kind: 'error', code: 'missing_processor', message: 'Enter a processor number (like 39) or a 0x address.' }
  }
  if (!isValidProcessorParam(p)) {
    return { kind: 'error', code: 'bad_processor', message: 'Processor must be a number (like 39) or a 0x address.' }
  }
  if (!c) {
    return { kind: 'error', code: 'missing_circuit', message: 'Enter a circuit id (whole number).' }
  }
  if (!isValidCircuitIdParam(c)) {
    return { kind: 'error', code: 'bad_circuit', message: 'Circuit id must be a whole number.' }
  }
  return { kind: 'ok', processor: p, circuitId: c, pins: null }
}
