import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { Address } from 'viem'
import { FAST_LOAD_DEADLINE_MS, withDeadline, type LiveCircuit } from '../../src/core/chain.ts'
import { packBits, unpackBits, type Hex } from '../../src/core/netlist.ts'
import { defaultProfile, type Pin, type PinProfile } from '../../src/core/profile.ts'
import { bindDecodedPins, buildCircuitPath, buildShareUrl, parseShareQuery } from '../../src/core/share.ts'
import { copyText } from '../copy.ts'
import { circuitKey, exampleFor, EXAMPLES } from '../app/examples.ts'
import { APP_TEXT, exampleTitle, formatTryError, translateError, useLang } from '../app/i18n.ts'
import {
  compareOnChainOutput,
  decodePins,
  defaultTryInputs,
  rangeHint,
  runOnce,
  type DecodedPin,
  type PinErrorMap,
  type PinInputValues,
} from '../app/tryit.ts'
import { describePin, SHARE_TEXT, translateShareError } from './i18n.ts'

export interface ShareAppProps {
  load: (processor: string, circuitId: string) => Promise<LiveCircuit>
  verifyEval?: (processor: Address, circuitId: bigint, inputsHex: Hex) => Promise<Hex>
  verifyStep?: (processor: Address, circuitId: bigint, stateHex: Hex, inputsHex: Hex) => Promise<{ newState: Hex; outputs: Hex }>
  search?: string
  loadTimeoutMs?: number
}

export const EXAMPLE_MEDIA: Record<string, { poster: string; webm: string; mp4: string }> = {
  '0x60918c204f3c94630d3d793738fc36293c8405d6#1023': {
    poster: '/media/ex-limiter-poster.webp',
    webm: '/media/ex-limiter.webm',
    mp4: '/media/ex-limiter.mp4',
  },
  '0xca6fa40e0b548aba9132f3f5050ee4c4c5eb7340#13': {
    poster: '/media/ex-adder-poster.webp',
    webm: '/media/ex-adder.webm',
    mp4: '/media/ex-adder.mp4',
  },
  '0xca6fa40e0b548aba9132f3f5050ee4c4c5eb7340#5': {
    poster: '/media/ex-sevenseg-poster.webp',
    webm: '/media/ex-sevenseg.webm',
    mp4: '/media/ex-sevenseg.mp4',
  },
  '0xca6fa40e0b548aba9132f3f5050ee4c4c5eb7340#12': {
    poster: '/media/ex-multiplier-poster.webp',
    webm: '/media/ex-multiplier.webm',
    mp4: '/media/ex-multiplier.mp4',
  },
  '0x839bdd6fa7a66416a609a735e11de5411b98574e#4': {
    poster: '/media/ex-counter-poster.webp',
    webm: '/media/ex-counter.webm',
    mp4: '/media/ex-counter.mp4',
  },
}

export const DEFAULT_MEDIA = {
  poster: '/media/how-pins-poster.webp',
  webm: '/media/how-pins.webm',
  mp4: '/media/how-pins.mp4',
}

const n = (x: number) => x.toLocaleString('en')
const message = (e: unknown) => (e as { shortMessage?: string }).shortMessage ?? (e as Error).message ?? String(e)
const shortAddr = (a: string) => `${a.slice(0, 8)}…${a.slice(-6)}`

export function ShareApp({ load, verifyEval, verifyStep, search, loadTimeoutMs = FAST_LOAD_DEADLINE_MS }: ShareAppProps) {
  const lang = useLang()
  const st = SHARE_TEXT[lang]
  const at = APP_TEXT[lang]
  const rawSearch = search ?? (typeof location !== 'undefined' ? location.search : '')
  const parsed = useMemo(() => parseShareQuery(rawSearch), [rawSearch])

  const [busy, setBusy] = useState(parsed.kind === 'ok')
  const [live, setLive] = useState<LiveCircuit | null>(null)
  const [profile, setProfile] = useState<PinProfile | null>(null)
  const [named, setNamed] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [pinMismatch, setPinMismatch] = useState('')
  const [pickForm, setPickForm] = useState({ processor: '', circuitId: '' })
  const [retryCount, setRetryCount] = useState(0)
  const turn = useRef(0)

  useEffect(() => {
    if (parsed.kind !== 'ok') {
      setBusy(false)
      setLive(null)
      setProfile(null)
      setLoadError('')
      setPinMismatch('')
      return
    }
    const mine = ++turn.current
    setBusy(true)
    setLoadError('')
    setPinMismatch('')
    withDeadline(load(parsed.processor, parsed.circuitId), loadTimeoutMs)
      .then((c) => {
        if (mine !== turn.current) return
        const where = { chainId: 196, processor: c.processor, circuitId: String(c.circuitId) }
        const key = circuitKey(c)
        if (parsed.pins) {
          const bound = bindDecodedPins(parsed.pins, where, c.flat)
          if (!bound.ok) {
            setLive(null)
            setProfile(null)
            setPinMismatch(bound.message)
            setBusy(false)
            return
          }
          setLive(c)
          setProfile(bound.profile)
          setNamed(true)
        } else {
          const ex = exampleFor(key)
          if (ex) {
            setLive(c)
            setProfile({ ...ex.profile, circuit: where })
            setNamed(true)
          } else {
            setLive(c)
            setProfile(defaultProfile(`Circuit${c.circuitId}`, where, c.flat))
            setNamed(false)
          }
        }
        setBusy(false)
      })
      .catch((e) => {
        if (mine !== turn.current) return
        setLive(null)
        setProfile(null)
        setLoadError(message(e))
        setBusy(false)
      })
  }, [parsed, retryCount, loadTimeoutMs])

  function navigateToCircuit(proc: string, cid: string) {
    const p = proc.trim()
    const c = cid.trim()
    if (!p || !c) return
    const href = buildCircuitPath('/c/', { processor: p, circuitId: c, lang: lang === 'zh' ? 'zh' : undefined })
    location.assign(href)
  }

  if (parsed.kind === 'error' || pinMismatch || loadError) {
    const errText =
      parsed.kind === 'error'
        ? translateShareError(parsed.code, parsed.message, lang)
        : pinMismatch
          ? st.mismatchPinsMsg(translateError(pinMismatch, lang))
          : translateError(loadError, lang)
    return (
      <>
        <section class="share-error-card" role="alert">
          <h1>{st.badLinkTitle}</h1>
          <p class="share-error-msg">{errText}</p>
          <p>{st.badLinkHint}</p>
          <div class="share-actions">
            {loadError && (
              <button type="button" class="btn" onClick={() => setRetryCount((k) => k + 1)}>
                {st.tryAgain}
              </button>
            )}
            <a class={loadError ? 'btn second' : 'btn'} href="/app/">{st.openInGenerator}</a>
            <a class="btn second" href="/c/">{st.examplesTitle}</a>
            <a class="btn outline" href="/docs/share">{st.docsLink}</a>
          </div>
        </section>
        <ExampleLinks lang={lang} />
      </>
    )
  }

  if (parsed.kind === 'empty') {
    return (
      <>
        <div class="share-picker-head">
          <div class="eyebrow">
            <span class="live-dot" aria-hidden="true" />
            <span>{st.pickerEyebrow}</span>
          </div>
          <h1>{st.pickerTitle}</h1>
          <p>{st.pickerLead}</p>
        </div>
        <section class="panel" aria-label={st.openBtn}>
          <form
            class="load"
            onSubmit={(e) => {
              e.preventDefault()
              navigateToCircuit(pickForm.processor, pickForm.circuitId)
            }}
          >
            <label class="field grow">
              {at.processorLabel}
              <input
                required
                autocomplete="off"
                spellcheck={false}
                placeholder="39"
                value={pickForm.processor}
                onInput={(e) => setPickForm({ ...pickForm, processor: e.currentTarget.value })}
              />
            </label>
            <label class="field">
              {at.circuitIdLabel}
              <input
                required
                autocomplete="off"
                inputMode="numeric"
                placeholder="13"
                value={pickForm.circuitId}
                onInput={(e) => setPickForm({ ...pickForm, circuitId: e.currentTarget.value })}
              />
            </label>
            <button type="submit" class="btn">{st.openBtn}</button>
            <a class="btn outline" href="/docs/share">{st.docsLink}</a>
          </form>
        </section>
        <ExampleLinks lang={lang} />
      </>
    )
  }

  if (busy || !live || !profile) {
    return (
      <div class="panel reading" role="status">
        {st.reading}
      </div>
    )
  }

  const c = live.flat
  const key = circuitKey(live)
  const media = EXAMPLE_MEDIA[key] ?? DEFAULT_MEDIA
  const sharePath = buildShareUrl({
    processor: parsed.processor,
    circuitId: parsed.circuitId,
    profile: named ? profile : null,
    lang: lang === 'zh' ? 'zh' : undefined,
  })
  const shareFullUrl = typeof location !== 'undefined' && location.origin && location.origin !== 'null' ? `${location.origin}${sharePath}` : sharePath
  const genHref = buildCircuitPath('/app/', {
    processor: parsed.processor,
    circuitId: parsed.circuitId,
    profile: named ? profile : null,
    lang: lang === 'zh' ? 'zh' : undefined,
  })
  const checkHref = buildCircuitPath('/check/', {
    processor: parsed.processor,
    circuitId: parsed.circuitId,
    profile: named ? profile : null,
    lang: lang === 'zh' ? 'zh' : undefined,
  })

  const gatesSummary = [
    `${n(c.counts.nand)} NAND`,
    c.counts.latch ? `${n(c.counts.latch)} LATCH` : '',
    c.counts.ref ? `${n(c.counts.ref)} REF` : '',
  ]
    .filter(Boolean)
    .join(' · ')

  const bitsLabel = (p: Pin) =>
    p.bitWidth === 1 ? st.bitSingle(p.bitOffset) : st.bitRange(p.bitOffset, p.bitOffset + p.bitWidth - 1)

  return (
    <>
      <section class="share-hero">
        <div>
          <div class="eyebrow">
            <span class="live-dot" aria-hidden="true" />
            <span>{st.eyebrow(parsed.processor, String(live.circuitId))}</span>
          </div>
          <h1>{profile.name}</h1>
          <p class="share-sub">
            {c.nState > 0 ? st.modeStateful(c.nState) : st.modeComb} · {gatesSummary}
          </p>
          <div class="share-actions">
            <button type="button" class="btn" key={`copy-${lang}`} onClick={(e) => copyText(e.currentTarget, shareFullUrl)}>
              {st.copyLink}
            </button>
            <a class="btn second" href={genHref}>{st.openInGenerator}</a>
            <a class="btn outline" href={checkHref}>{st.checkBeforeBuy}</a>
            <a class="btn outline" href="/play/">{st.playLink}</a>
          </div>
        </div>
        <div class="share-media-wrap">
          <div class="media-3d is-static">
            <img class="media-poster" src={media.poster} alt="" width="560" height="350" decoding="async" />
          </div>
        </div>
      </section>

      {!named && (
        <div class="share-unnamed" role="status">
          <div>
            <strong>{st.unnamedTitle}</strong>
            <p>{st.unnamedBody}</p>
          </div>
          <a class="btn second small" href={genHref}>{st.nameInGenerator}</a>
        </div>
      )}

      <dl class="share-facts" aria-label="Circuit facts">
        <div class="share-fact">
          <dt>{st.factProcessor}</dt>
          <dd>
            <a href={`https://www.oklink.com/xlayer/address/${live.processor}`} target="_blank" rel="noopener noreferrer">
              {shortAddr(live.processor)}
            </a>
          </dd>
        </div>
        <div class="share-fact">
          <dt>{st.factCircuit}</dt>
          <dd>#{live.circuitId.toString()}</dd>
        </div>
        <div class="share-fact">
          <dt>{st.factPins}</dt>
          <dd>{c.nIn} in → {c.nOut} out</dd>
        </div>
        <div class="share-fact">
          <dt>{st.factGates}</dt>
          <dd>{gatesSummary}</dd>
        </div>
      </dl>

      <div class="share-io-grid">
        <section class="share-io-card" aria-label={st.whatGoesIn}>
          <h2>
            {st.whatGoesIn}
            <span>{c.nIn} {c.nIn === 1 ? 'bit' : 'bits'}</span>
          </h2>
          {c.nIn === 0 ? (
            <p class="try-note">{st.noInputsPlain}</p>
          ) : (
            <ul class="share-pin-list">
              {profile.inputs.map((pin) => (
                <li class="share-pin-item" key={pin.name}>
                  <span class="share-pin-name">{pin.name}</span>
                  <span class="share-pin-desc">{describePin(pin, lang)}</span>
                  <span class="share-pin-bits">{bitsLabel(pin)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section class="share-io-card" aria-label={st.whatComesOut}>
          <h2>
            {st.whatComesOut}
            <span>{c.nOut} {c.nOut === 1 ? 'bit' : 'bits'}</span>
          </h2>
          <ul class="share-pin-list">
            {profile.outputs.map((pin) => (
              <li class="share-pin-item" key={pin.name}>
                <span class="share-pin-name">{pin.name}</span>
                <span class="share-pin-desc">{describePin(pin, lang)}</span>
                <span class="share-pin-bits">{bitsLabel(pin)}</span>
              </li>
            ))}
          </ul>
          {c.nState > 0 && (
            <p class="share-memory-note">
              {st.memoryNote(c.nState, profile.state.map((p) => p.name).join(', '))}
            </p>
          )}
        </section>
      </div>

      <ShareTryPanel
        live={live}
        profile={profile}
        verifyEval={verifyEval}
        verifyStep={verifyStep}
      />
    </>
  )
}

interface ShareSnapshot {
  prevStateWord: bigint
  inputHex: Hex
  outputHex: Hex
  outputWord: bigint
  nextStateWord: bigint
  nextStateHex: Hex
  outputs: DecodedPin[]
}

export function ShareTryPanel({
  live,
  profile,
  verifyEval,
  verifyStep,
}: {
  live: LiveCircuit
  profile: PinProfile
  verifyEval?: ShareAppProps['verifyEval']
  verifyStep?: ShareAppProps['verifyStep']
}) {
  const lang = useLang()
  const t = APP_TEXT[lang]
  const st = SHARE_TEXT[lang]
  const c = live.flat
  const stateful = c.nState > 0

  const [rawInputs, setRawInputs] = useState<PinInputValues>(() => defaultTryInputs(profile))
  const [errors, setErrors] = useState<PinErrorMap>({})
  const [tryState, setTryState] = useState(0n)
  const [beat, setBeat] = useState(0)
  const [snapshot, setSnapshot] = useState<ShareSnapshot | null>(() => {
    if (stateful) return null
    const init = runOnce(c, profile, defaultTryInputs(profile), 0n)
    return init.ok
      ? {
          prevStateWord: 0n,
          inputHex: init.inputHex,
          outputHex: init.outputHex,
          outputWord: init.outputWord,
          nextStateWord: init.nextStateWord,
          nextStateHex: init.nextStateHex,
          outputs: init.outputs,
        }
      : null
  })
  const [showRaw, setShowRaw] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [verifyResult, setVerifyResult] = useState<{ matches: boolean; hex: string } | null>(null)
  const [verifyError, setVerifyError] = useState('')

  function updateInput(name: string, val: string | boolean) {
    const next = { ...rawInputs, [name]: val }
    setRawInputs(next)
    setVerifyResult(null)
    setVerifyError('')
    if (!stateful) {
      const res = runOnce(c, profile, next, 0n)
      if (res.ok) {
        setErrors({})
        setSnapshot({
          prevStateWord: 0n,
          inputHex: res.inputHex,
          outputHex: res.outputHex,
          outputWord: res.outputWord,
          nextStateWord: res.nextStateWord,
          nextStateHex: res.nextStateHex,
          outputs: res.outputs,
        })
      } else {
        setErrors(res.errors)
        setSnapshot(null)
      }
    } else if (errors[name]) {
      const copy = { ...errors }
      delete copy[name]
      setErrors(copy)
    }
  }

  function handleRun() {
    setVerifyResult(null)
    setVerifyError('')
    const res = runOnce(c, profile, rawInputs, 0n)
    if (!res.ok) {
      setErrors(res.errors)
      setSnapshot(null)
      return
    }
    setErrors({})
    setSnapshot({
      prevStateWord: 0n,
      inputHex: res.inputHex,
      outputHex: res.outputHex,
      outputWord: res.outputWord,
      nextStateWord: res.nextStateWord,
      nextStateHex: res.nextStateHex,
      outputs: res.outputs,
    })
  }

  function handleStep() {
    setVerifyResult(null)
    setVerifyError('')
    const res = runOnce(c, profile, rawInputs, tryState)
    if (!res.ok) {
      setErrors(res.errors)
      return
    }
    setErrors({})
    const prevStateWord = tryState
    setTryState(res.nextStateWord)
    setBeat((b) => b + 1)
    setSnapshot({
      prevStateWord,
      inputHex: res.inputHex,
      outputHex: res.outputHex,
      outputWord: res.outputWord,
      nextStateWord: res.nextStateWord,
      nextStateHex: res.nextStateHex,
      outputs: res.outputs,
    })
  }

  function handleReset() {
    setTryState(0n)
    setBeat(0)
    setSnapshot(null)
    setErrors({})
    setVerifyResult(null)
    setVerifyError('')
  }

  async function handleVerify() {
    setVerifyResult(null)
    setVerifyError('')
    if (!stateful) {
      if (!verifyEval) return
      const res = runOnce(c, profile, rawInputs, 0n)
      if (!res.ok) {
        setErrors(res.errors)
        setSnapshot(null)
        return
      }
      setErrors({})
      setSnapshot({
        prevStateWord: 0n,
        inputHex: res.inputHex,
        outputHex: res.outputHex,
        outputWord: res.outputWord,
        nextStateWord: res.nextStateWord,
        nextStateHex: res.nextStateHex,
        outputs: res.outputs,
      })
      setVerifying(true)
      try {
        const onChainHex = await verifyEval(live.processor, live.circuitId, res.inputHex)
        const cmp = compareOnChainOutput(onChainHex, c.nOut, res.outputWord)
        setVerifyResult({ matches: cmp.matches, hex: onChainHex })
      } catch (e) {
        setVerifyError(message(e))
      }
      setVerifying(false)
    } else {
      if (!verifyStep || !snapshot) return
      setVerifying(true)
      try {
        const stateHex = packBits(snapshot.prevStateWord, c.nState)
        const reply = await verifyStep(live.processor, live.circuitId, stateHex, snapshot.inputHex)
        const outMatches = unpackBits(reply.outputs, c.nOut) === snapshot.outputWord
        const stateMatches = unpackBits(reply.newState, c.nState) === snapshot.nextStateWord
        setVerifyResult({ matches: outMatches && stateMatches, hex: `${reply.outputs} / ${reply.newState}` })
      } catch (e) {
        setVerifyError(message(e))
      }
      setVerifying(false)
    }
  }

  const currentStatePins = useMemo(() => decodePins(profile.state, tryState), [profile.state, tryState])
  const side = stateful ? t.trySideStateful(c.nState) : t.trySideComb

  return (
    <section class="panel" id="try" aria-label={t.tryTitle}>
      <h2>
        {t.tryTitle}
        <small>{side}</small>
      </h2>
      <div class="try-body">
        <form
          class="try-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (stateful) handleStep()
            else handleRun()
          }}
        >
          {c.nIn === 0 ? (
            <p class="try-note">{t.tryNoInputs}</p>
          ) : profile.inputs.length === 0 ? (
            <p class="try-note">{t.tryNoNamedInputs}</p>
          ) : (
            <div class="try-inputs">
              {profile.inputs.map((pin) => {
                const err = errors[pin.name]
                const fieldId = `share-in-${pin.name}`
                const errId = `share-err-${pin.name}`
                if (pin.type === 'boolean') {
                  const checked = Boolean(rawInputs[pin.name])
                  return (
                    <div class="try-field try-field-bool" key={pin.name}>
                      <label class="try-bool" for={fieldId}>
                        <span class="check">
                          <input
                            id={fieldId}
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => updateInput(pin.name, e.currentTarget.checked)}
                          />
                        </span>
                        <span class="try-pin-name">{pin.name}</span>{' '}
                        <code class="try-bool-val">{checked ? 'true' : 'false'}</code>
                      </label>
                    </div>
                  )
                }
                return (
                  <div class="try-field" key={pin.name}>
                    <label class="field" for={fieldId}>
                      <span class="try-label-row">
                        <span class="try-pin-name">{pin.name}</span>{' '}
                        <span class="try-hint">{rangeHint(pin.bitWidth)}</span>
                      </span>
                      <input
                        id={fieldId}
                        inputMode="numeric"
                        autocomplete="off"
                        spellcheck={false}
                        value={String(rawInputs[pin.name] ?? '')}
                        aria-invalid={!!err}
                        aria-describedby={err ? errId : undefined}
                        onInput={(e) => updateInput(pin.name, e.currentTarget.value)}
                      />
                    </label>
                    {err && <p class="try-error" id={errId} role="alert">{formatTryError(err, lang)}</p>}
                  </div>
                )
              })}
            </div>
          )}

          <div class="try-actions">
            {stateful ? (
              <>
                <button type="submit" class="btn">{t.tryStep}</button>
                <button type="button" class="btn second" onClick={handleReset}>{t.tryReset}</button>
                {verifyStep && snapshot && (
                  <button type="button" class="btn outline" disabled={verifying} onClick={handleVerify}>
                    {verifying ? t.tryVerifying : t.tryVerify}
                  </button>
                )}
              </>
            ) : (
              <>
                <button type="submit" class="btn">{t.tryRun}</button>
                {verifyEval && (
                  <button type="button" class="btn second" disabled={verifying} onClick={handleVerify}>
                    {verifying ? t.tryVerifying : t.tryVerify}
                  </button>
                )}
              </>
            )}
            <label class="try-raw-toggle">
              <span class="check">
                <input type="checkbox" checked={showRaw} onChange={(e) => setShowRaw(e.currentTarget.checked)} />
              </span>
              <span>{t.tryShowBytes}</span>
            </label>
          </div>
        </form>

        <div class="try-results" aria-live="polite">
          {stateful && (
            <div class="try-state-bar">
              <span class="try-section-label">{t.tryStateLabel}</span>
              <span class="try-beat">{t.tryBeatCount(beat)}</span>
              <dl class="try-kv">
                {currentStatePins.length > 0 ? (
                  currentStatePins.map((p) => (
                    <div key={p.name}>
                      <dt>{p.name}</dt>
                      <dd data-try-state={p.name}>{p.display}</dd>
                    </div>
                  ))
                ) : (
                  <div>
                    <dt>{t.tryStateWord}</dt>
                    <dd data-try-state="word">{tryState.toString()}</dd>
                  </div>
                )}
              </dl>
            </div>
          )}

          <div class="try-outputs-box">
            <span class="try-section-label">{t.tryOutputsLabel}</span>
            {stateful && !snapshot && <p class="try-note">{t.tryBeforeStep}</p>}
            <dl class="try-kv">
              {profile.outputs.map((pin) => {
                const found = snapshot?.outputs.find((o) => o.name === pin.name)
                return (
                  <div key={pin.name}>
                    <dt>{pin.name}</dt>
                    <dd data-try-output={pin.name}>{found ? found.display : '—'}</dd>
                  </div>
                )
              })}
            </dl>
          </div>

          {showRaw && (
            <div class="try-raw">
              <dl class="try-raw-kv">
                <div>
                  <dt>{t.tryRawIn}</dt>
                  <dd><code>{snapshot ? snapshot.inputHex : '—'}</code></dd>
                </div>
                <div>
                  <dt>{t.tryRawOut}</dt>
                  <dd><code>{snapshot ? snapshot.outputHex : '—'}</code></dd>
                </div>
                {stateful && (
                  <div>
                    <dt>{t.tryRawState}</dt>
                    <dd><code>{snapshot ? snapshot.nextStateHex : '—'}</code></dd>
                  </div>
                )}
              </dl>
            </div>
          )}

          {verifyResult && (
            <div class={`try-verify ${verifyResult.matches ? 'match' : 'mismatch'}`} role="status">
              <span class="try-badge">
                {stateful
                  ? verifyResult.matches
                    ? st.tryVerifyStateMatch
                    : st.tryVerifyStateMismatch
                  : verifyResult.matches
                    ? t.tryMatch
                    : t.tryMismatch}
              </span>
              <span class="try-returned">{t.tryReturned}: <code>{verifyResult.hex}</code></span>
            </div>
          )}

          {verifyError && <p class="error" role="alert">{translateError(verifyError, lang)}</p>}
        </div>
      </div>
    </section>
  )
}

function ExampleLinks({ lang }: { lang: 'en' | 'zh' }) {
  const st = SHARE_TEXT[lang]
  return (
    <section aria-labelledby="share-examples-heading">
      <h2 id="share-examples-heading">{st.examplesTitle}</h2>
      <div class="share-picker-cards">
        {EXAMPLES.map((ex) => {
          const media = EXAMPLE_MEDIA[circuitKey(ex.profile.circuit)] ?? DEFAULT_MEDIA
          const href = buildShareUrl({
            processor: ex.processor,
            circuitId: ex.circuitId,
            profile: ex.profile,
            lang: lang === 'zh' ? 'zh' : undefined,
          })
          return (
            <a class="example-card" href={href} key={`${ex.processor}-${ex.circuitId}`}>
              <div class="media-3d example-media is-static">
                <img class="media-poster" src={media.poster} alt="" width="560" height="350" loading="lazy" decoding="async" />
              </div>
              <div class="example-body">
                <div class="example-meta">
                  <span class="example-id">Proc {ex.processor} · #{ex.circuitId}</span>
                </div>
                <h3>{exampleTitle(ex.title, lang)}</h3>
                <p>{ex.profile.inputs.map((p) => p.name).join(', ') || 'memory'} → {ex.profile.outputs.map((p) => p.name).join(', ')}</p>
              </div>
            </a>
          )
        })}
      </div>
    </section>
  )
}
