import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { Chip3DController } from './chip3d.ts'
import { PLAY_CIRCUITS, type PlayCircuitId } from './puzzles.ts'
import { reactiveView } from './reactive.ts'

interface Props {
  circuit: PlayCircuitId
  inputWord: bigint
  outputWord: bigint | null
  stateWord: bigint
  beat: number
  reducedMotion: boolean
}

type StageMode = 'loading' | 'webgl' | 'fallback'

function canTryWebGL(): boolean {
  return typeof window !== 'undefined' && typeof WebGLRenderingContext !== 'undefined'
}

/** Real-time lazy-loaded WebGL 3D chip stage that reacts to switches and real evaluated outputs. */
export function ReactiveChip({ circuit, inputWord, outputWord, stateWord, beat, reducedMotion }: Props) {
  const view = useMemo(
    () => reactiveView(circuit, inputWord, outputWord, stateWord, beat),
    [circuit, inputWord, outputWord, stateWord, beat],
  )
  const meta = PLAY_CIRCUITS[circuit]

  const hostRef = useRef<HTMLDivElement>(null)
  const controllerRef = useRef<Chip3DController | null>(null)
  const latestViewRef = useRef(view)
  latestViewRef.current = view

  const [mode, setMode] = useState<StageMode>(() => (canTryWebGL() ? 'loading' : 'fallback'))
  const [videoPlaying, setVideoPlaying] = useState(false)
  const [videoFailed, setVideoFailed] = useState(false)

  // Reset fallback video state when switching circuits
  useEffect(() => {
    setVideoPlaying(false)
    setVideoFailed(false)
  }, [circuit])

  // Lazily load Three.js stage only on /play/ when WebGL is available
  useEffect(() => {
    if (!canTryWebGL()) {
      setMode('fallback')
      return
    }

    let cancelled = false

    import('./chip3d.ts')
      .then(({ createChip3DStage }) => {
        if (cancelled || !hostRef.current) return
        const ctrl = createChip3DStage({
          container: hostRef.current,
          reducedMotion,
          onLoading: () => {
            if (!cancelled) setMode('loading')
          },
          onReady: () => {
            if (!cancelled) setMode('webgl')
          },
          onError: () => {
            if (!cancelled) setMode('fallback')
          },
        })
        if (!ctrl) {
          setMode('fallback')
          return
        }
        controllerRef.current = ctrl
        ctrl.setState(latestViewRef.current)
      })
      .catch(() => {
        if (!cancelled) setMode('fallback')
      })

    return () => {
      cancelled = true
      controllerRef.current?.dispose()
      controllerRef.current = null
    }
  }, [])

  // Push every real evaluated state change to the live 3D engine
  useEffect(() => {
    controllerRef.current?.setState(view)
  }, [view])

  // Sync reducedMotion preference changes
  useEffect(() => {
    controllerRef.current?.setReducedMotion(reducedMotion)
  }, [reducedMotion])

  const showFallbackVideo = mode === 'fallback' && !reducedMotion && !videoFailed
  const classes = [
    'media-3d',
    'play-chip-media',
    'play-reactive',
    mode === 'webgl' ? 'is-webgl' : '',
    showFallbackVideo && videoPlaying ? 'is-playing' : '',
    reducedMotion || videoFailed ? 'is-static' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div class={classes} data-play-frame={view.key} data-play-stage={mode} aria-hidden="true">
      <img
        class="media-poster play-3d-poster"
        src={meta.poster}
        alt=""
        width="560"
        height="350"
        decoding="async"
      />
      {showFallbackVideo && (
        <video
          key={circuit}
          class="play-fallback-video"
          autoPlay
          loop
          muted
          playsInline
          preload="metadata"
          poster={meta.poster}
          onPlaying={() => setVideoPlaying(true)}
          onError={() => setVideoFailed(true)}
        >
          <source src={meta.webm} type="video/webm" />
          <source src={meta.mp4} type="video/mp4" />
        </video>
      )}
      <div ref={hostRef} class="play-3d-host" />
    </div>
  )
}
