import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { Address } from 'viem'
import rawCompareSet from '../../data/compare-set.json'
import { FAST_LOAD_DEADLINE_MS, withDeadline, type DirectRefInfo, type LiveCircuit } from '../../src/core/chain.ts'
import { parseCheckPaste, validateCheckFields } from '../../src/core/check-input.ts'
import {
  compareAgainstSet,
  expandCompareSet,
  type CompareSet,
  type CompareSetFile,
  type CopyMatch,
  type CopyReport,
} from '../../src/core/compare.ts'
import { hexToBytes, refsOf, type Hex } from '../../src/core/netlist.ts'
import { runOnChainCheck, type OnChainCheckReport } from '../../src/core/onchain-check.ts'
import { defaultProfile, type PinProfile } from '../../src/core/profile.ts'
import { bindDecodedPins, buildCircuitPath, parseShareQuery, type DecodedPinSpec } from '../../src/core/share.ts'
import { circuitKey, exampleFor } from '../app/examples.ts'
import { translateError, useLang } from '../app/i18n.ts'
import { EXAMPLE_MEDIA, ShareTryPanel } from '../c/ShareApp.tsx'
import { copyText } from '../copy.ts'
import { CHECK_TEXT, translateCheckInputError } from './i18n.ts'

export interface CheckAppProps {
  load: (processor: string, circuitId: string) => Promise<LiveCircuit>
  verifyEval: (processor: Address, circuitId: bigint, inputsHex: Hex) => Promise<Hex>
  verifyStep: (processor: Address, circuitId: bigint, stateHex: Hex, inputsHex: Hex) => Promise<{ newState: Hex; outputs: Hex }>
  ownerOf?: (processor: Address, circuitId: bigint) => Promise<Address | null>
  compareSet?: CompareSet
  search?: string
  loadTimeoutMs?: number
}

const DEFAULT_COMPARE_SET = expandCompareSet(rawCompareSet as unknown as CompareSetFile)
const DEFAULT_CHECK_POSTER = '/media/how-verify-poster.webp'

const SAMPLE_CIRCUITS = [
  { label: '39 #13 · Adder', labelZh: '39 #13 · 加法器', processor: '39', circuitId: '13' },
  { label: '39 #12 · Multiplier', labelZh: '39 #12 · 乘法器', processor: '39', circuitId: '12' },
  { label: '222 #1023 · Rate limiter', labelZh: '222 #1023 · 限流器', processor: '222', circuitId: '1023' },
  { label: '0 #4 · Counter', labelZh: '0 #4 · 计数器', processor: '0', circuitId: '4' },
  { label: '12 #7 · REF circuit', labelZh: '12 #7 · REF 子电路', processor: '12', circuitId: '7' },
  { label: '39 #5 · Seven-segment', labelZh: '39 #5 · 七段译码器', processor: '39', circuitId: '5' },
] as const

const n = (x: number) => x.toLocaleString('en')
const message = (e: unknown) => (e as { shortMessage?: string }).shortMessage ?? (e as Error).message ?? String(e)
const shortAddr = (a: string) => `${a.slice(0, 8)}…${a.slice(-6)}`

interface ActiveTarget {
  processor: string
  circuitId: string
  pins: DecodedPinSpec | null
}

function matchLabel(m: CopyMatch, lang: 'en' | 'zh'): string {
  if (m.processor) {
    return lang === 'zh' ? `处理器 ${m.processor} #${m.circuitId}` : `processor ${m.processor} #${m.circuitId}`
  }
  return `${shortAddr(m.address)} #${m.circuitId}`
}

export function CheckApp({
  load,
  verifyEval,
  verifyStep,
  ownerOf,
  compareSet = DEFAULT_COMPARE_SET,
  search,
  loadTimeoutMs = FAST_LOAD_DEADLINE_MS,
}: CheckAppProps) {
  const lang = useLang()
  const ct = CHECK_TEXT[lang]
  const rawSearch = search ?? (typeof location !== 'undefined' ? location.search : '')
  const initialQuery = useMemo(() => parseShareQuery(rawSearch), [rawSearch])

  const [pasteText, setPasteText] = useState('')
  const [procField, setProcField] = useState(initialQuery.kind === 'ok' ? initialQuery.processor : '')
  const [cidField, setCidField] = useState(initialQuery.kind === 'ok' ? initialQuery.circuitId : '')
  const [inputError, setInputError] = useState<{ code: Parameters<typeof translateCheckInputError>[0]; message: string } | null>(
    initialQuery.kind === 'error' ? { code: initialQuery.code, message: initialQuery.message } : null,
  )

  const [target, setTarget] = useState<ActiveTarget | null>(
    initialQuery.kind === 'ok'
      ? { processor: initialQuery.processor, circuitId: initialQuery.circuitId, pins: initialQuery.pins }
      : null,
  )
  const [retryCount, setRetryCount] = useState(0)
  const [runRetryCount, setRunRetryCount] = useState(0)

  const [busy, setBusy] = useState(initialQuery.kind === 'ok')
  const [loadError, setLoadError] = useState('')
  const [live, setLive] = useState<LiveCircuit | null>(null)
  const [profile, setProfile] = useState<PinProfile | null>(null)
  const [named, setNamed] = useState(false)
  const [pinsFromLink, setPinsFromLink] = useState(false)
  const [pinsIgnored, setPinsIgnored] = useState(false)
  const [holder, setHolder] = useState<Address | null>(null)
  const [runBusy, setRunBusy] = useState(false)
  const [runReport, setRunReport] = useState<OnChainCheckReport | null>(null)

  const turn = useRef(0)
  const runTurn = useRef(0)

  // Keep shareable URL in sync with loaded target and language
  useEffect(() => {
    if (!live || !target || typeof history === 'undefined' || typeof location === 'undefined') return
    const nextPath = buildCircuitPath('/check/', {
      processor: target.processor,
      circuitId: String(live.circuitId),
      profile: pinsFromLink && profile ? profile : null,
      lang: lang === 'zh' ? 'zh' : undefined,
    })
    if (location.pathname + location.search !== nextPath) {
      history.replaceState(null, '', nextPath)
    }
  }, [live, target, pinsFromLink, profile, lang])

  // Load circuit + optional ownerOf when target changes
  useEffect(() => {
    if (!target) {
      setBusy(false)
      setLive(null)
      setProfile(null)
      setLoadError('')
      setHolder(null)
      setRunReport(null)
      return
    }
    const mine = ++turn.current
    setBusy(true)
    setLoadError('')
    setPinsIgnored(false)
    setHolder(null)
    setRunReport(null)

    withDeadline(load(target.processor, target.circuitId), loadTimeoutMs)
      .then((c) => {
        if (mine !== turn.current) return
        const where = { chainId: 196, processor: c.processor, circuitId: String(c.circuitId) }
        const key = circuitKey(c)
        let resolvedProfile: PinProfile
        let isNamed = false
        let fromLink = false
        let ignored = false

        if (target.pins) {
          const bound = bindDecodedPins(target.pins, where, c.flat)
          if (bound.ok) {
            resolvedProfile = bound.profile
            isNamed = true
            fromLink = true
          } else {
            ignored = true
            const ex = exampleFor(key)
            if (ex) {
              resolvedProfile = { ...ex.profile, circuit: where }
              isNamed = true
            } else {
              resolvedProfile = defaultProfile(`Circuit${c.circuitId}`, where, c.flat)
            }
          }
        } else {
          const ex = exampleFor(key)
          if (ex) {
            resolvedProfile = { ...ex.profile, circuit: where }
            isNamed = true
          } else {
            resolvedProfile = defaultProfile(`Circuit${c.circuitId}`, where, c.flat)
          }
        }

        setLive(c)
        setProfile(resolvedProfile)
        setNamed(isNamed)
        setPinsFromLink(fromLink)
        setPinsIgnored(ignored)
        setBusy(false)

        if (typeof history !== 'undefined' && typeof location !== 'undefined') {
          const nextPath = buildCircuitPath('/check/', {
            processor: target.processor,
            circuitId: String(c.circuitId),
            profile: fromLink ? resolvedProfile : null,
            lang: lang === 'zh' ? 'zh' : undefined,
          })
          if (location.pathname + location.search !== nextPath) {
            history.replaceState(null, '', nextPath)
          }
        }

        if (ownerOf) {
          withDeadline(ownerOf(c.processor, c.circuitId), Math.min(loadTimeoutMs, 8_000))
            .then((addr) => {
              if (mine === turn.current) setHolder(addr)
            })
            .catch(() => {
              /* omit holder cleanly on failure */
            })
        }
      })
      .catch((e) => {
        if (mine !== turn.current) return
        setLive(null)
        setProfile(null)
        setLoadError(message(e))
        setBusy(false)
      })
  }, [target, retryCount, loadTimeoutMs])

  // Run read-only on-chain eval/step checks whenever live circuit changes or retried
  useEffect(() => {
    if (!live) {
      setRunBusy(false)
      setRunReport(null)
      return
    }
    const mine = ++runTurn.current
    setRunBusy(true)
    setRunReport(null)

    withDeadline(
      runOnChainCheck(live.processor, live.circuitId, live.flat, {
        evalOnChain: verifyEval,
        stepOnChain: verifyStep,
      }),
      loadTimeoutMs,
    )
      .then((rep) => {
        if (mine !== runTurn.current) return
        setRunReport(rep)
        setRunBusy(false)
      })
      .catch((e) => {
        if (mine !== runTurn.current) return
        setRunReport({
          status: 'error',
          stateful: live.flat.nState > 0,
          matched: 0,
          total: 0,
          checks: [],
          error: message(e),
        })
        setRunBusy(false)
      })
  }, [live, runRetryCount, loadTimeoutMs])

  const copyReport: CopyReport | null = useMemo(() => {
    if (!live) return null
    return compareAgainstSet(
      { processor: live.processor, circuitId: live.circuitId, netlist: live.netlist, flat: live.flat },
      compareSet,
    )
  }, [live, compareSet])

  function startCheck(next: ActiveTarget) {
    setInputError(null)
    setProcField(next.processor)
    setCidField(next.circuitId)
    setTarget(next)
    setRetryCount((k) => k + 1)
  }

  function handlePasteSubmit(e: Event) {
    e.preventDefault()
    const currentHost = typeof location !== 'undefined' ? location.hostname : undefined
    const parsed = parseCheckPaste(pasteText, { currentHost })
    if (parsed.kind === 'error') {
      setInputError({ code: parsed.code, message: parsed.message })
      return
    }
    startCheck({ processor: parsed.processor, circuitId: parsed.circuitId, pins: parsed.pins })
  }

  function handleFieldsSubmit(e: Event) {
    e.preventDefault()
    const parsed = validateCheckFields(procField, cidField)
    if (parsed.kind === 'error') {
      setInputError({ code: parsed.code, message: parsed.message })
      return
    }
    startCheck({ processor: parsed.processor, circuitId: parsed.circuitId, pins: null })
  }

  const directRefs: DirectRefInfo[] = useMemo(() => {
    if (!live) return []
    if (live.directRefs) return live.directRefs
    return refsOf(live.circuit).map((r) => ({
      processor: r.cpu as Address,
      circuitId: r.id,
      nIn: 0,
      nOut: 0,
      nState: 0,
      gateCount: 0,
      nand: 0,
      latch: 0,
      ref: 0,
    }))
  }, [live])

  const resultKey = live ? circuitKey(live) : ''
  const heroPoster = (live ? EXAMPLE_MEDIA[resultKey]?.poster : undefined) ?? DEFAULT_CHECK_POSTER

  const checkSharePath =
    live && target
      ? buildCircuitPath('/check/', {
          processor: target.processor,
          circuitId: String(live.circuitId),
          profile: pinsFromLink && profile ? profile : null,
          lang: lang === 'zh' ? 'zh' : undefined,
        })
      : '/check/'
  const checkShareFullUrl =
    typeof location !== 'undefined' && location.origin && location.origin !== 'null'
      ? `${location.origin}${checkSharePath}`
      : checkSharePath

  const sharePageHref =
    live && target
      ? buildCircuitPath('/c/', {
          processor: target.processor,
          circuitId: String(live.circuitId),
          profile: named && profile ? profile : null,
          lang: lang === 'zh' ? 'zh' : undefined,
        })
      : '/c/'

  const genHref =
    live && target
      ? buildCircuitPath('/app/', {
          processor: target.processor,
          circuitId: String(live.circuitId),
          profile: named && profile ? profile : null,
          lang: lang === 'zh' ? 'zh' : undefined,
        })
      : '/app/'

  return (
    <>
      <section class="check-head">
        <div>
          <div class="eyebrow">
            <span class="live-dot" aria-hidden="true" />
            <span>{ct.eyebrow}</span>
          </div>
          <h1>{ct.title}</h1>
          <p class="check-lead">{ct.lead}</p>
        </div>
        <div class="check-head-media">
          <div class="media-3d is-static">
            <img class="media-poster" src={heroPoster} alt="" width="560" height="350" decoding="async" />
          </div>
        </div>
      </section>

      <section class="panel check-form-panel" aria-label={ct.formAria}>
        <form class="check-paste-form" onSubmit={handlePasteSubmit} noValidate>
          <label class="field grow" for="check-paste">
            {ct.pasteLabel}
            <input
              id="check-paste"
              autocomplete="off"
              spellcheck={false}
              placeholder={ct.pastePlaceholder}
              value={pasteText}
              aria-invalid={!!inputError}
              onInput={(e) => {
                setPasteText(e.currentTarget.value)
                if (inputError) setInputError(null)
              }}
            />
          </label>
          <button type="submit" class="btn" disabled={busy}>
            {busy ? ct.checkingBtn : ct.pasteBtn}
          </button>
        </form>

        <div class="check-or" aria-hidden="true">
          <span>{ct.orEnter}</span>
        </div>

        <form class="load" onSubmit={handleFieldsSubmit} noValidate>
          <label class="field grow" for="check-proc">
            {ct.procLabel}
            <input
              id="check-proc"
              autocomplete="off"
              spellcheck={false}
              placeholder="39"
              value={procField}
              onInput={(e) => {
                setProcField(e.currentTarget.value)
                if (inputError) setInputError(null)
              }}
            />
          </label>
          <label class="field" for="check-cid">
            {ct.cidLabel}
            <input
              id="check-cid"
              autocomplete="off"
              inputMode="numeric"
              placeholder="13"
              value={cidField}
              onInput={(e) => {
                setCidField(e.currentTarget.value)
                if (inputError) setInputError(null)
              }}
            />
          </label>
          <button type="submit" class="btn second" disabled={busy}>
            {busy ? ct.checkingBtn : ct.checkBtn}
          </button>
          <a class="btn outline" href="/docs/check">
            {ct.docsLink}
          </a>
        </form>

        {inputError && (
          <p class="error" role="alert">
            {translateCheckInputError(inputError.code, inputError.message, lang)}
          </p>
        )}

        <div class="examples" role="group" aria-labelledby="check-samples-label">
          <span id="check-samples-label">{ct.samplesLabel}</span>
          {SAMPLE_CIRCUITS.map((s) => (
            <button
              type="button"
              key={`${s.processor}-${s.circuitId}`}
              disabled={busy}
              aria-pressed={!!target && target.processor === s.processor && target.circuitId === s.circuitId}
              onClick={() => startCheck({ processor: s.processor, circuitId: s.circuitId, pins: null })}
            >
              {lang === 'zh' ? s.labelZh : s.label}
            </button>
          ))}
        </div>
      </section>

      {busy && (
        <div class="panel reading" role="status">
          {ct.reading}
        </div>
      )}

      {!busy && loadError && (
        <section class="share-error-card" role="alert">
          <h2>{ct.loadErrorTitle}</h2>
          <p class="share-error-msg">{translateError(loadError, lang)}</p>
          <div class="share-actions">
            <button type="button" class="btn" onClick={() => setRetryCount((k) => k + 1)}>
              {ct.tryAgain}
            </button>
            <a class="btn outline" href="/docs/check">
              {ct.docsLink}
            </a>
          </div>
        </section>
      )}

      {!busy && live && profile && target && copyReport && (
        <div class="check-results">
          <section class="panel check-result-top" aria-label={profile.name}>
            <div class="check-result-head">
              <div>
                <div class="eyebrow">
                  <span class="live-dot" aria-hidden="true" />
                  <span>{ct.resultEyebrow(target.processor, String(live.circuitId))}</span>
                </div>
                <h2>{profile.name}</h2>
              </div>
              <div class="check-result-actions">
                <button type="button" class="btn small" key={`copy-${lang}`} onClick={(e) => copyText(e.currentTarget, checkShareFullUrl)}>
                  {ct.copyLink}
                </button>
                <a class="btn second small" href={sharePageHref}>
                  {ct.circuitPage}
                </a>
                <a class="btn outline small" href={genHref}>
                  {ct.openInGenerator}
                </a>
              </div>
            </div>

            {pinsIgnored && (
              <p class="share-note" role="status">
                {ct.pinsIgnoredNote}
              </p>
            )}

            <dl class="share-facts check-facts" aria-label={ct.sizeTitle}>
              <div class="share-fact">
                <dt>{ct.inputsLabel}</dt>
                <dd>{ct.bitsUnit(live.flat.nIn)}</dd>
              </div>
              <div class="share-fact">
                <dt>{ct.outputsLabel}</dt>
                <dd>{ct.bitsUnit(live.flat.nOut)}</dd>
              </div>
              <div class="share-fact">
                <dt>{ct.nandLabel}</dt>
                <dd>{n(live.flat.counts.nand)}</dd>
              </div>
              <div class="share-fact">
                <dt>{ct.latchesLabel}</dt>
                <dd>{live.flat.nState > 0 ? ct.memoryYes(live.flat.nState) : ct.memoryNo}</dd>
              </div>
              <div class="share-fact">
                <dt>{ct.bytesLabel}</dt>
                <dd>{n(hexToBytes(live.netlist).length)} B</dd>
              </div>
              {holder && (
                <div class="share-fact">
                  <dt>{ct.holderLabel}</dt>
                  <dd>
                    <a
                      href={`https://www.oklink.com/xlayer/address/${holder}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={holder}
                    >
                      {shortAddr(holder)}
                    </a>
                  </dd>
                </div>
              )}
            </dl>
          </section>

          <div class="check-grid">
            <section class="panel check-card" aria-label={ct.runTitle}>
              <h2>{ct.runTitle}</h2>
              {runBusy && (
                <p class="check-status-note" role="status">
                  {ct.runChecking}
                </p>
              )}
              {!runBusy && runReport && (
                <>
                  {runReport.status === 'ok' && (
                    <p class="check-verdict ok" role="status">
                      {ct.runMatch(runReport.matched, runReport.total)}
                    </p>
                  )}
                  {runReport.status === 'mismatch' && (
                    <p class="check-verdict warn" role="alert">
                      {ct.runMismatch(runReport.matched, runReport.total)}
                    </p>
                  )}
                  {runReport.status === 'error' && (
                    <div class="check-run-err" role="alert">
                      <p class="error">{ct.runError(translateError(runReport.error ?? '', lang))}</p>
                      <button type="button" class="btn second small" onClick={() => setRunRetryCount((k) => k + 1)}>
                        {ct.tryAgain}
                      </button>
                    </div>
                  )}
                  {runReport.checks.length > 0 && (
                    <details class="check-details">
                      <summary>{ct.runDetails}</summary>
                      <div class="box">
                        <table class="data check-vec-table">
                          <thead>
                            <tr>
                              <th scope="col">{ct.runColInput}</th>
                              {runReport.stateful && <th scope="col">{ct.runColState}</th>}
                              <th scope="col">{ct.runColLocal}</th>
                              <th scope="col">{ct.runColChain}</th>
                              <th scope="col">{ct.runColMatch}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {runReport.checks.map((row, idx) => (
                              <tr key={idx}>
                                <td><code>{row.inputHex}</code></td>
                                {runReport.stateful && <td><code>{row.stateHex ?? '0x'}</code></td>}
                                <td><code>{row.localOutHex}</code></td>
                                <td><code>{row.chainOutHex ?? '—'}</code></td>
                                <td class={row.matches ? 'cell-ok' : 'cell-bad'}>
                                  {row.matches ? ct.runYes : ct.runNo}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </details>
                  )}
                </>
              )}
            </section>

            <section class="panel check-card" aria-label={ct.copiesTitle}>
              <h2>{ct.copiesTitle}</h2>
              <CopyResultBody report={copyReport} combinedBits={live.flat.nIn + live.flat.nState} lang={lang} />
              <p class="check-scope">{ct.copyScope(copyReport.comparedCount, copyReport.block)}</p>
            </section>
          </div>

          <section class="panel check-card" aria-label={ct.buildsTitle}>
            <h2>{ct.buildsTitle}</h2>
            {directRefs.length === 0 ? (
              <p class="check-muted">{ct.buildsNone}</p>
            ) : (
              <ul class="check-ref-list">
                {directRefs.map((ref) => {
                  const refHref = buildCircuitPath('/check/', {
                    processor: ref.processor,
                    circuitId: ref.circuitId,
                    lang: lang === 'zh' ? 'zh' : undefined,
                  })
                  return (
                    <li class="check-ref-item" key={`${ref.processor}-${ref.circuitId}`}>
                      <a href={refHref} title={ref.processor}>
                        <code>{shortAddr(ref.processor)}</code> #{ref.circuitId.toString()}
                      </a>
                      <span class="check-ref-meta">
                        {ref.gateCount > 0 ? ct.buildsGates(ref.nand, ref.latch) : ''}
                        {ref.nOut > 0 ? ` · ${ct.buildsPins(ref.nIn, ref.nOut)}` : ''}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          {!named && (
            <div class="share-unnamed" role="status">
              <div>
                <strong>{ct.unnamedTitle}</strong>
                <p>{ct.unnamedBody}</p>
              </div>
              <a class="btn second small" href={genHref}>
                {ct.nameInGenerator}
              </a>
            </div>
          )}

          <ShareTryPanel
            key={`${live.processor}#${live.circuitId}-${named ? profile.name : 'raw'}`}
            live={live}
            profile={profile}
            verifyEval={verifyEval}
            verifyStep={verifyStep}
          />

          <section class="panel check-self" aria-label={ct.selfCheckTitle}>
            <h2>{ct.selfCheckTitle}</h2>
            <ul class="check-self-list">
              {ct.selfCheckItems(copyReport.comparedCount, copyReport.block).map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
            <p class="check-self-more">
              <a href="/docs/check">{ct.docsLink} →</a>
            </p>
          </section>
        </div>
      )}
    </>
  )
}

function MatchLinks({ matches, lang }: { matches: CopyMatch[]; lang: 'en' | 'zh' }) {
  const ct = CHECK_TEXT[lang]
  const shown = matches.slice(0, 4)
  const extra = matches.length - shown.length
  return (
    <>
      {shown.map((m, i) => {
        const href = buildCircuitPath('/check/', {
          processor: m.processor ?? m.address,
          circuitId: m.circuitId,
          lang: lang === 'zh' ? 'zh' : undefined,
        })
        return (
          <span key={`${m.address}-${m.circuitId}`}>
            {i > 0 ? ', ' : ''}
            <a href={href}>{matchLabel(m, lang)}</a>
          </span>
        )
      })}
      {extra > 0 && <span class="check-more-count"> ({ct.copyMore(extra)})</span>}
    </>
  )
}

function CopyResultBody({ report, combinedBits, lang }: { report: CopyReport; combinedBits: number; lang: 'en' | 'zh' }) {
  const ct = CHECK_TEXT[lang]
  if (report.kind === 'exact_copy') {
    return (
      <div class="check-copy-body">
        <p class="check-verdict info">
          {ct.copyExactPrefix} <MatchLinks matches={report.exactMatches} lang={lang} />.
        </p>
        {report.sameFunctionMatches.length > 0 && (
          <p class="check-muted">
            {ct.copyAlsoSameFn} <MatchLinks matches={report.sameFunctionMatches} lang={lang} />.
          </p>
        )}
      </div>
    )
  }
  if (report.kind === 'same_function') {
    return (
      <p class="check-verdict info">
        {ct.copySameFnPrefix} <MatchLinks matches={report.sameFunctionMatches} lang={lang} /> {ct.copyDiffBytesNote}.
      </p>
    )
  }
  if (report.kind === 'not_done') {
    return (
      <div class="check-copy-body">
        <p class="check-verdict neutral">{ct.copyNotDoneHeadline(report.comparedCount)}</p>
        <p class="check-muted">{ct.copyNotDoneReason(combinedBits)}</p>
      </div>
    )
  }
  return <p class="check-verdict neutral">{ct.copyNoMatch(report.comparedCount)}</p>
}
