import { useEffect, useRef, useState } from 'preact/hooks'
import { reactiveFrames, reactiveView } from './reactive.ts'
import type { PlayCircuitId } from './puzzles.ts'

interface Props {
  circuit: PlayCircuitId
  inputWord: bigint
  outputWord: bigint | null
  stateWord: bigint
  beat: number
  reducedMotion: boolean
}

/** 3D chip panel that swaps and layers rendered stills to follow the real evaluated answer. */
export function ReactiveChip({ circuit, inputWord, outputWord, stateWord, beat, reducedMotion }: Props) {
  const view = reactiveView(circuit, inputWord, outputWord, stateWord, beat)
  const [shown, setShown] = useState(view)
  const [prev, setPrev] = useState<string | null>(null)
  const timer = useRef<number | null>(null)

  // Crossfade the bottom frame when it changes (digit, gate, memory chamber).
  useEffect(() => {
    if (view.base !== shown.base && !reducedMotion) {
      setPrev(shown.base)
      if (timer.current !== null) clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setPrev(null), 320)
    } else if (view.base !== shown.base) {
      setPrev(null)
    }
    setShown(view)
  }, [view.key, view.base])

  useEffect(() => {
    if (typeof Image === 'undefined') return
    for (const src of reactiveFrames(circuit)) {
      const img = new Image()
      img.decoding = 'async'
      img.src = src
    }
  }, [circuit])

  return (
    <div
      class={`media-3d play-chip-media play-reactive${reducedMotion ? ' is-static' : ''}`}
      data-play-frame={shown.key}
      aria-hidden="true"
    >
      {prev && prev !== shown.base && <img class="media-poster play-frame" src={prev} alt="" width="560" height="350" decoding="async" />}
      <img key={shown.base} class="media-poster play-frame play-frame-base" src={shown.base} alt="" width="560" height="350" decoding="async" />
      {shown.overlays.map((src) => (
        <img key={src} class="media-poster play-frame play-frame-lit" src={src} alt="" width="560" height="350" decoding="async" />
      ))}
    </div>
  )
}
