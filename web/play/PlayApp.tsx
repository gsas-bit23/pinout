import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { LiveCircuit } from '../../src/core/chain.ts'
import { evaluate } from '../../src/core/netlist.ts'
import { buildShareUrl } from '../../src/core/share.ts'
import { EXAMPLES } from '../app/examples.ts'
import { translateError, useLang } from '../app/i18n.ts'
import { PLAY_TEXT } from './i18n.ts'
import {
  freePlaySwitchesFor,
  PLAY_CIRCUIT_LIST,
  PLAY_CIRCUITS,
  PUZZLE_LEVELS,
  readBit,
  runBeat,
  toggleBit,
  type PlayCircuitId,
  type SwitchDef,
} from './puzzles.ts'

export interface PlayAppProps {
  load: (processor: string, circuitId: string) => Promise<LiveCircuit>
}

export function PlayApp({ load }: PlayAppProps) {
  const lang = useLang()
  const t = PLAY_TEXT[lang]

  const [mode, setMode] = useState<'puzzles' | 'free'>('puzzles')
  const [levelIndex, setLevelIndex] = useState(0)
  const [solved, setSolved] = useState<Record<string, boolean>>({})
  const [freeCircuitId, setFreeCircuitId] = useState<PlayCircuitId>('sevenseg')

  const [cache, setCache] = useState<Partial<Record<PlayCircuitId, LiveCircuit>>>({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const activeLevel = PUZZLE_LEVELS[levelIndex]!
  const activeCircuitId: PlayCircuitId = mode === 'puzzles' ? activeLevel.circuit : freeCircuitId
  const meta = PLAY_CIRCUITS[activeCircuitId]
  const live = cache[activeCircuitId] ?? null

  const [inputWord, setInputWord] = useState<bigint>(activeLevel.initialInput)
  const [stateWord, setStateWord] = useState<bigint>(0n)
  const [beat, setBeat] = useState(0)
  const [lastStepOutput, setLastStepOutput] = useState<bigint | null>(null)
  const [lastStepInput, setLastStepInput] = useState<bigint | null>(null)
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'try-again'; text: string } | null>(null)
  const [showHint, setShowHint] = useState(false)
  const [pulsing, setPulsing] = useState(false)
  const pulseTimer = useRef<number | null>(null)
  const reqId = useRef(0)
  const [playingMedia, setPlayingMedia] = useState(false)
  const reducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    [],
  )

  useEffect(() => {
    setPlayingMedia(false)
  }, [activeCircuitId])

  function triggerPulse() {
    setPulsing(false)
    if (pulseTimer.current !== null) clearTimeout(pulseTimer.current)
    requestAnimationFrame(() => {
      setPulsing(true)
      pulseTimer.current = window.setTimeout(() => setPulsing(false), 580)
    })
  }

  // Load real circuit from X Layer whenever activeCircuitId changes and isn't cached yet
  useEffect(() => {
    if (cache[activeCircuitId]) {
      setLoading(false)
      setError('')
      return
    }
    const mine = ++reqId.current
    setLoading(true)
    setError('')
    load(meta.processor, meta.circuitId)
      .then((c) => {
        if (mine !== reqId.current) return
        setCache((prev) => ({ ...prev, [activeCircuitId]: c }))
        setLoading(false)
      })
      .catch((e) => {
        if (mine !== reqId.current) return
        setError((e as Error).message ?? String(e))
        setLoading(false)
      })
  }, [activeCircuitId])

  // Reset board state when switching level or mode/free circuit
  useEffect(() => {
    setInputWord(mode === 'puzzles' ? activeLevel.initialInput : activeCircuitId === 'limiter' ? 1n : 0n)
    setStateWord(0n)
    setBeat(0)
    setLastStepOutput(null)
    setLastStepInput(null)
    setFeedback(null)
    setShowHint(false)
  }, [mode, levelIndex, freeCircuitId])

  const switches: SwitchDef[] = mode === 'puzzles' ? activeLevel.switches : freePlaySwitchesFor(activeCircuitId)

  // Real TAP-02 evaluation for combinational circuits
  const currentOutput: bigint | null = useMemo(() => {
    if (!live) return null
    if (meta.stateful) return lastStepOutput
    return evaluate(live.flat, inputWord).outputs
  }, [live, meta.stateful, inputWord, lastStepOutput])

  const solvedCount = Object.values(solved).filter(Boolean).length
  const allSolved = solvedCount === PUZZLE_LEVELS.length

  function handleToggle(bit: number) {
    const next = toggleBit(inputWord, bit)
    setInputWord(next)
    setFeedback(null)
    triggerPulse()
  }

  function handleStep() {
    if (!live) return
    const res = runBeat(live.flat, inputWord, stateWord)
    const nextBeat = beat + 1
    setStateWord(res.state)
    setBeat(nextBeat)
    setLastStepOutput(res.outputs)
    setLastStepInput(inputWord)
    triggerPulse()

    if (mode === 'puzzles') {
      const ok = activeLevel.isSolved({
        flat: live.flat,
        inputWord,
        outputWord: res.outputs,
        stateWord: res.state,
        beat: nextBeat,
        lastStepInput: inputWord,
      })
      if (ok) {
        setSolved((prev) => ({ ...prev, [activeLevel.id]: true }))
        setFeedback({ kind: 'ok', text: lang === 'zh' ? activeLevel.successZh : activeLevel.successEn })
      } else {
        setFeedback(null)
      }
    }
  }

  function handleReset() {
    setStateWord(0n)
    setBeat(0)
    setLastStepOutput(null)
    setLastStepInput(null)
    setFeedback(null)
  }

  function handleCheck() {
    if (!live || mode !== 'puzzles') return
    const ok = activeLevel.isSolved({
      flat: live.flat,
      inputWord,
      outputWord: currentOutput,
      stateWord,
      beat,
      lastStepInput,
    })
    if (ok) {
      setSolved((prev) => ({ ...prev, [activeLevel.id]: true }))
      setFeedback({ kind: 'ok', text: lang === 'zh' ? activeLevel.successZh : activeLevel.successEn })
    } else {
      const msg =
        activeCircuitId === 'limiter'
          ? t.wrongLimiter
          : activeCircuitId === 'counter'
            ? t.wrongCounter
            : t.wrongComb
      setFeedback({ kind: 'try-again', text: msg })
    }
  }

  function retryLoad() {
    const mine = ++reqId.current
    setLoading(true)
    setError('')
    load(meta.processor, meta.circuitId)
      .then((c) => {
        if (mine !== reqId.current) return
        setCache((prev) => ({ ...prev, [activeCircuitId]: c }))
        setLoading(false)
      })
      .catch((e) => {
        if (mine !== reqId.current) return
        setError((e as Error).message ?? String(e))
        setLoading(false)
      })
  }

  const exampleMatch = EXAMPLES.find((e) => e.processor === meta.processor && e.circuitId === meta.circuitId)
  const shareHref = buildShareUrl({
    processor: meta.processor,
    circuitId: meta.circuitId,
    profile: exampleMatch?.profile ?? null,
    lang: lang === 'zh' ? 'zh' : undefined,
  })

  function handleSwitchKeyDown(e: KeyboardEvent, idx: number) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const btns = (e.currentTarget as HTMLElement).closest('.play-card')?.querySelectorAll<HTMLButtonElement>('.play-switch')
    if (!btns || !btns.length) return
    const next = (idx + step + btns.length) % btns.length
    btns[next]?.focus()
  }

  const renderSwitchGroup = (group: 'main' | 'a' | 'b', title?: string, val?: bigint) => {
    const list = switches.filter((s) => s.group === group)
    if (!list.length) return null
    const startOffset = switches.indexOf(list[0]!)
    return (
      <div class="play-switch-group" key={group}>
        {title && (
          <div class="play-group-head">
            <span>{title}</span>
            {val !== undefined && <span class="play-group-val">{t.valueNow(val.toString())}</span>}
          </div>
        )}
        <div class={`play-switches${list.length <= 2 ? ' single-col' : ''}`}>
          {list.map((sw, i) => {
            const on = readBit(inputWord, sw.bit)
            return (
              <button
                type="button"
                class="play-switch"
                key={sw.bit}
                aria-pressed={on}
                onClick={() => handleToggle(sw.bit)}
                onKeyDown={(e) => handleSwitchKeyDown(e, startOffset + i)}
              >
                <span>{lang === 'zh' ? sw.labelZh : sw.labelEn}</span>
                <span class="play-switch-pill">
                  <span>{on ? t.switchOn : t.switchOff}</span>
                  <span class="play-switch-led" aria-hidden="true" />
                </span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  const hasInputsLit = inputWord !== 0n
  const hasOutputsLit = currentOutput !== null && currentOutput !== 0n

  return (
    <>
      <div class="play-head">
        <div>
          <div class="eyebrow">
            <span class="live-dot" aria-hidden="true" />
            <span>{t.eyebrow}</span>
          </div>
          <h1>{t.title}</h1>
          <p>{t.lead}</p>
        </div>

        <div class="play-mode-switch" role="group" aria-label="Play mode">
          <button type="button" aria-pressed={mode === 'puzzles'} onClick={() => setMode('puzzles')}>
            {t.modePuzzles}
          </button>
          <button type="button" aria-pressed={mode === 'free'} onClick={() => setMode('free')}>
            {t.modeFree}
          </button>
        </div>
      </div>

      {mode === 'puzzles' ? (
        <>
          <div class="play-level-bar">
            <div class="play-levels" role="group" aria-label="Puzzle levels">
              {PUZZLE_LEVELS.map((lvl, i) => {
                const done = !!solved[lvl.id]
                return (
                  <button
                    type="button"
                    key={lvl.id}
                    class={`play-level-btn${done ? ' is-done' : ''}`}
                    aria-current={i === levelIndex ? 'step' : undefined}
                    onClick={() => setLevelIndex(i)}
                  >
                    <span class="play-level-badge" aria-hidden="true">{done ? '✓' : i + 1}</span>
                    <span>{t.levelLabel(i)}</span>
                    {done && <span class="sr">{t.levelDoneSr}</span>}
                  </button>
                )
              })}
            </div>
            <span class="play-progress-pill" aria-live="polite">
              {t.levelProgress(solvedCount, PUZZLE_LEVELS.length)}
            </span>
          </div>

          <section class="play-mission" aria-label={lang === 'zh' ? activeLevel.titleZh : activeLevel.titleEn}>
            <div class="play-mission-top">
              <h2>
                {t.levelLabel(levelIndex)}: {lang === 'zh' ? activeLevel.titleZh : activeLevel.titleEn}
              </h2>
              <button
                type="button"
                class="btn outline small"
                aria-expanded={showHint}
                onClick={() => setShowHint((h) => !h)}
              >
                {showHint ? t.hideHint : t.showHint}
              </button>
            </div>
            <p>{lang === 'zh' ? activeLevel.promptZh : activeLevel.promptEn}</p>
            {showHint && (
              <div class="play-hint-box" role="note">
                {lang === 'zh' ? activeLevel.hintZh : activeLevel.hintEn}
              </div>
            )}
          </section>
        </>
      ) : (
        <div class="play-free-picker" role="group" aria-label={t.freePickTitle}>
          {PLAY_CIRCUIT_LIST.map((item) => (
            <button
              type="button"
              key={item.id}
              aria-pressed={freeCircuitId === item.id}
              onClick={() => setFreeCircuitId(item.id)}
            >
              {lang === 'zh' ? item.titleZh : item.titleEn}
            </button>
          ))}
        </div>
      )}

      {loading && !live && (
        <div class="panel reading" role="status">
          {t.reading}
        </div>
      )}

      {error && !live && (
        <section class="panel" role="alert">
          <p class="error">{translateError(error, lang)}</p>
          <p class="again">
            <button type="button" class="btn" onClick={retryLoad}>{t.retry}</button>
          </p>
        </section>
      )}

      {live && (
        <>
          <div class={`play-board${pulsing ? ' is-pulsing' : ''}`}>
            {/* Left: Big tactile switches */}
            <section class="play-card" aria-label={t.switchesTitle}>
              <div class="play-card-head">
                <h3>{t.switchesTitle}</h3>
                <span class="play-card-tag">
                  {activeCircuitId === 'sevenseg'
                    ? t.valueNow((inputWord & 0xfn).toString())
                    : meta.stateful
                      ? t.beatCount(beat)
                      : `${live.flat.nIn} in`}
                </span>
              </div>

              {switches.length === 0 ? (
                <p class="try-note">{t.noSwitches}</p>
              ) : activeCircuitId === 'adder' ? (
                <>
                  {renderSwitchGroup('a', t.sideA, inputWord & 0xffffn)}
                  {renderSwitchGroup('b', t.sideB, (inputWord >> 16n) & 0xffffn)}
                </>
              ) : activeCircuitId === 'multiplier' ? (
                <>
                  {renderSwitchGroup('a', t.sideA, inputWord & 0xffn)}
                  {renderSwitchGroup('b', t.sideB, (inputWord >> 8n) & 0xffn)}
                </>
              ) : (
                renderSwitchGroup('main')
              )}

              {meta.stateful && (
                <div class="play-switch-actions">
                  <button type="button" class="btn" onClick={handleStep}>
                    {activeCircuitId === 'counter' ? t.nextBeatBtn : t.stepBtn}
                  </button>
                  <button type="button" class="btn second" onClick={handleReset}>
                    {t.resetBtn}
                  </button>
                </div>
              )}
            </section>

            {/* Input bus */}
            <div class="play-bus play-bus-in" aria-hidden="true">
              <span class={`play-wire${hasInputsLit || meta.stateful ? ' is-hot' : ''}`} />
              <span class={`play-wire${hasInputsLit ? ' is-hot' : ''}`} />
              <span class={`play-wire${hasInputsLit || meta.stateful ? ' is-hot' : ''}`} />
            </div>

            {/* Center: Real 3D Chip Visual */}
            <section class="play-card play-chip-card" aria-label={t.chipTitle}>
              <div class="play-card-head">
                <h3>{lang === 'zh' ? meta.titleZh : meta.titleEn}</h3>
                <span class="play-card-tag">Proc {meta.processor} · #{meta.circuitId}</span>
              </div>

              <div class={`media-3d play-chip-media${reducedMotion ? ' is-static' : playingMedia ? ' is-playing' : ''}`}>
                <img
                  class="media-poster"
                  src={meta.poster}
                  alt=""
                  width="560"
                  height="350"
                  decoding="async"
                />
                {!reducedMotion && (
                  <video
                    key={meta.id}
                    muted
                    playsInline
                    loop
                    autoPlay
                    preload="metadata"
                    poster={meta.poster}
                    width="560"
                    height="350"
                    aria-hidden="true"
                    onPlaying={() => setPlayingMedia(true)}
                  >
                    <source src={meta.webm} type="video/webm" />
                    <source src={meta.mp4} type="video/mp4" />
                  </video>
                )}
              </div>

              <div class="play-chip-meta">
                <span>{lang === 'zh' ? meta.shortZh : meta.shortEn}</span>
                <span>
                  {live.flat.counts.nand} NAND{live.flat.counts.latch ? ` · ${live.flat.counts.latch} LATCH` : ''}
                </span>
              </div>

              {meta.stateful && (
                <div class="play-memory-box" aria-live="polite">
                  <div class="play-memory-head">
                    <strong>{t.memoryBadge}</strong>
                    <span class="play-card-tag">{t.beatCount(beat)}</span>
                  </div>
                  <div class="play-memory-dots" aria-hidden="true">
                    {[0, 1, 2].map((slot) => (
                      <span
                        key={slot}
                        class={`play-memory-dot${
                          activeCircuitId === 'limiter'
                            ? Number(stateWord) > slot
                              ? ' is-lit'
                              : ''
                            : Number(stateWord) === slot
                              ? ' is-lit'
                              : ''
                        }`}
                      />
                    ))}
                  </div>
                  <p>
                    {activeCircuitId === 'limiter'
                      ? t.memoryExplainLimiter(Number(stateWord))
                      : t.memoryExplainCounter(Number(stateWord))}
                  </p>
                </div>
              )}
            </section>

            {/* Output bus */}
            <div class="play-bus play-bus-out" aria-hidden="true">
              <span class={`play-wire${hasOutputsLit ? ' is-hot' : ''}`} />
              <span class={`play-wire${hasOutputsLit ? ' is-hot' : ''}`} />
              <span class={`play-wire${hasOutputsLit ? ' is-hot' : ''}`} />
            </div>

            {/* Right: Real Output Lights */}
            <section class="play-card" aria-label={t.resultTitle}>
              <div class="play-card-head">
                <h3>{t.resultTitle}</h3>
                <span class="play-card-tag">{live.flat.nOut} out</span>
              </div>

              <div class="play-output-stage" aria-live="polite">
                {activeCircuitId === 'sevenseg' && currentOutput !== null && (
                  <>
                    <div class="seg-panel" role="img" aria-label={t.segTitle}>
                      {(['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const).map((seg, idx) => {
                        const on = readBit(currentOutput, idx)
                        return <span key={seg} class={`seg-bar seg-${seg}${on ? ' is-on' : ''}`} data-seg={seg} data-on={on ? '1' : '0'} />
                      })}
                    </div>
                    <div class="seg-bits">
                      {(['a', 'b', 'c', 'd', 'e', 'f', 'g'] as const).map((seg, idx) => {
                        const on = readBit(currentOutput, idx)
                        return (
                          <span key={seg} class={`seg-bit${on ? ' is-on' : ''}`}>
                            {seg}:{on ? '1' : '0'}
                          </span>
                        )
                      })}
                    </div>
                  </>
                )}

                {activeCircuitId === 'adder' && currentOutput !== null && (
                  <div class="play-number-lamp">
                    <span class="play-big-num" data-play-output="sum">{currentOutput.toString()}</span>
                    <span class="play-eq">
                      {(inputWord & 0xffffn).toString()} + {((inputWord >> 16n) & 0xffffn).toString()} = {currentOutput.toString()}
                    </span>
                  </div>
                )}

                {activeCircuitId === 'multiplier' && currentOutput !== null && (
                  <div class="play-number-lamp">
                    <span class="play-big-num" data-play-output="product">{currentOutput.toString()}</span>
                    <span class="play-eq">
                      {(inputWord & 0xffn).toString()} × {((inputWord >> 8n) & 0xffn).toString()} = {currentOutput.toString()}
                    </span>
                  </div>
                )}

                {activeCircuitId === 'limiter' && (
                  <div
                    class={`play-lamp${currentOutput === null ? '' : readBit(currentOutput, 0) ? ' is-yes' : ' is-no'}`}
                    data-play-output="allow"
                  >
                    <div class="play-lamp-orb" aria-hidden="true" />
                    <span class="play-lamp-text">
                      {currentOutput === null
                        ? t.allowWait
                        : readBit(currentOutput, 0)
                          ? t.allowYes
                          : t.allowNo}
                    </span>
                    {currentOutput !== null && (
                      <span class="play-lamp-sub">
                        {t.remainingSlots(Number((currentOutput >> 1n) & 3n))}
                      </span>
                    )}
                  </div>
                )}

                {activeCircuitId === 'counter' && (
                  <div
                    class={`play-lamp${currentOutput === null ? '' : readBit(currentOutput, 0) ? ' is-yes' : ''}`}
                    data-play-output="tick"
                  >
                    <div class="play-lamp-orb" aria-hidden="true" />
                    <span class="play-lamp-text">
                      {currentOutput === null
                        ? t.tickWait
                        : readBit(currentOutput, 0)
                          ? t.tickOn
                          : t.tickOff}
                    </span>
                    <span class="play-lamp-sub">{t.beatCount(beat)}</span>
                  </div>
                )}
              </div>
            </section>
          </div>

          <div class="play-footer-bar">
            <div class="play-footer-actions">
              {mode === 'puzzles' && (
                <button type="button" class="btn" onClick={handleCheck}>
                  {t.checkBtn}
                </button>
              )}
              {mode === 'puzzles' && solved[activeLevel.id] && levelIndex < PUZZLE_LEVELS.length - 1 && (
                <button type="button" class="btn second" onClick={() => setLevelIndex((i) => i + 1)}>
                  {t.nextPuzzle}
                </button>
              )}
            </div>
            <div class="play-meta-links">
              <a href={shareHref}>{t.inspectLink} →</a>
              <a href="/docs/play">{t.docsLink} →</a>
            </div>
          </div>

          {feedback && (
            <div class={`play-feedback ${feedback.kind}`} role="status">
              <p>{feedback.text}</p>
              {feedback.kind === 'ok' && mode === 'puzzles' && levelIndex < PUZZLE_LEVELS.length - 1 && (
                <button type="button" class="btn" onClick={() => setLevelIndex((i) => i + 1)}>
                  {t.nextPuzzle}
                </button>
              )}
            </div>
          )}

          {mode === 'puzzles' && allSolved && (
            <div class="play-feedback ok" role="status">
              <div>
                <strong>{t.allSolvedTitle}</strong>
                <p>{t.allSolvedBody}</p>
              </div>
              <button type="button" class="btn second" onClick={() => setMode('free')}>
                {t.modeFree}
              </button>
            </div>
          )}
        </>
      )}
    </>
  )
}
