import { getLang, subscribeLang, type UILang } from '../i18n.ts'

export interface CircuitPinSpec {
  name: string
  bits: string
  value: string
  type: string
}

export interface CircuitDiagramSpec {
  id: string
  tabLabel: string
  tabLabelZh: string
  chipName: string
  chipMeta: string
  chipMetaZh: string
  rawInputHex: string
  rawOutputHex: string
  inputs: CircuitPinSpec[]
  outputs: CircuitPinSpec[]
  /** Optional latch/memory state transition (rendered explicitly as state/memory, never as an output pin). */
  state?: CircuitPinSpec
  solidityCallHtml: string
  resultBadge: string
  ariaLabel: string
  ariaLabelZh: string
}

export const HERO_CIRCUITS: CircuitDiagramSpec[] = [
  {
    id: 'adder16',
    tabLabel: 'Adder16 · #13',
    tabLabelZh: '16位加法器 · #13',
    chipName: 'Adder16',
    chipMeta: 'Proc 39 · 447 NAND',
    chipMetaZh: '处理器 39 · 447 NAND',
    rawInputHex: 'hex"b0045901"',
    rawOutputHex: 'hex"090600"',
    inputs: [
      { name: 'a', bits: 'bits 0–15', value: '1200', type: 'uint16' },
      { name: 'b', bits: 'bits 16–31', value: '345', type: 'uint16' },
    ],
    outputs: [{ name: 'sum', bits: 'bits 0–16', value: '1545', type: 'uint24' }],
    solidityCallHtml:
      '<span class="t">Adder</span>.<span class="f">eval</span>(<span class="t">Inputs</span>({a: <span class="n">1200</span>, b: <span class="n">345</span>})).sum',
    resultBadge: '// 1545',
    ariaLabel:
      '3D processor animation showing raw bytes hex"b0045901" entering Adder16 pins a=1200 and b=345, the titanium lid lifting to reveal the glowing etched silicon die, and hex"090600" emerging decoded to sum=1545',
    ariaLabelZh:
      '三维处理器动画：原始字节 hex"b0045901" 进入 Adder16 引脚 a=1200 与 b=345，钛金属盖板升起展示发光硅片电路，输出 hex"090600" 解包为 sum=1545',
  },
  {
    id: 'limiter1023',
    tabLabel: 'Limiter · #1023',
    tabLabelZh: '限流器 · #1023',
    chipName: 'RateLimiter',
    chipMeta: 'Proc 222 · 24 NAND · 2 LATCH',
    chipMetaZh: '处理器 222 · 24 NAND · 2 锁存',
    rawInputHex: 'hex"01"',
    rawOutputHex: 'hex"05"',
    inputs: [
      { name: 'call', bits: 'bit 0', value: 'true', type: 'bool' },
      { name: 'newWindow', bits: 'bit 1', value: 'false', type: 'bool' },
    ],
    outputs: [
      { name: 'allow', bits: 'bit 0', value: 'true', type: 'bool' },
      { name: 'remaining', bits: 'bits 1–2', value: '2', type: 'uint8' },
    ],
    state: { name: 'used', bits: 'bits 0–1', value: '0 → 1', type: 'uint8' },
    solidityCallHtml:
      '<span class="t">Limiter</span>.<span class="f">step</span>(s, <span class="t">Inputs</span>({call: <span class="k">true</span>, newWindow: <span class="k">false</span>}))',
    resultBadge: '// allow: true, remaining: 2',
    ariaLabel:
      '3D processor animation showing raw byte hex"01" entering live mainnet RateLimiter circuit #1023 pins call=true and newWindow=false on a fresh window, updating memory state used from 0 to 1, and returning hex"05" decoded to allow=true and remaining=2',
    ariaLabelZh:
      '三维处理器动画：原始字节 hex"01" 进入主网限流器电路 #1023 的 call=true 与 newWindow=false 引脚，状态内存 used 由 0 变为 1，返回 hex"05" 并解包为 allow=true、remaining=2',
  },
]

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function renderOverlayMarkup(spec: CircuitDiagramSpec, lang: UILang): string {
  const rawLabel = lang === 'zh' ? '输入字节' : 'RAW INPUT'
  const outLabel = lang === 'zh' ? '输出字节' : 'RAW OUTPUT'
  const memLabel = lang === 'zh' ? '状态内存' : 'MEMORY'
  const chipMeta = lang === 'zh' ? spec.chipMetaZh : spec.chipMeta

  const inputRows = spec.inputs
    .map(
      (pin) => `
      <div class="pin-callout pin-in">
        <span class="pin-dot" aria-hidden="true"></span>
        <div class="pin-info">
          <span class="pin-meta">${esc(pin.bits)} · ${esc(pin.type)}</span>
          <div class="pin-main"><strong>${esc(pin.name)}</strong><em>${esc(pin.value)}</em></div>
        </div>
      </div>`,
    )
    .join('')

  const outputRows = spec.outputs
    .map(
      (pin) => `
      <div class="pin-callout pin-out">
        <div class="pin-info">
          <span class="pin-meta">${esc(pin.type)} · ${esc(pin.bits)}</span>
          <div class="pin-main"><strong>${esc(pin.name)}</strong><em>${esc(pin.value)}</em></div>
        </div>
        <span class="pin-dot" aria-hidden="true"></span>
      </div>`,
    )
    .join('')

  const stateHtml = spec.state
    ? `<div class="pin-state-line">${esc(memLabel)} · ${esc(spec.state.name)}: ${esc(spec.state.value)}</div>`
    : ''

  return `
    <div class="hero-overlay-col hero-overlay-left" data-phase="in">
      <div class="pin-hex-line"><span>${esc(rawLabel)}</span><code>${esc(spec.rawInputHex)}</code></div>
      ${inputRows}
    </div>
    <div class="hero-overlay-center" data-phase="die">
      <span class="pin-chip-name">${esc(spec.chipName)}</span>
      <span class="pin-chip-meta">${esc(chipMeta)}</span>
      ${stateHtml}
    </div>
    <div class="hero-overlay-col hero-overlay-right" data-phase="out">
      <div class="pin-hex-line"><span>${esc(outLabel)}</span><code>${esc(spec.rawOutputHex)}</code></div>
      ${outputRows}
    </div>`
}

/** Renders the SSR shell for the 3D hero processor stage (real HTML pin overlays over self-hosted 3D Cycles video). */
export function renderHeroStageShell(spec: CircuitDiagramSpec, lang: UILang, specs: CircuitDiagramSpec[] = HERO_CIRCUITS): string {
  const aria = lang === 'zh' ? spec.ariaLabelZh : spec.ariaLabel
  const tabs =
    specs.length > 1
      ? `<div class="stage-tabs" role="group" aria-label="${lang === 'zh' ? '切换示例电路' : 'Switch example circuit'}" data-zh-aria-label="切换示例电路">${specs
          .map(
            (s, i) =>
              `<button type="button" data-ckt-idx="${i}" aria-pressed="${s.id === spec.id ? 'true' : 'false'}" data-zh="${esc(s.tabLabelZh)}">${esc(lang === 'zh' ? s.tabLabelZh : s.tabLabel)}</button>`,
          )
          .join('')}</div>`
      : ''

  return `
    <div class="stage-top">
      <div class="stage-title">
        <span class="live-dot" aria-hidden="true"></span>
        <span data-zh="实时引脚映射">${esc(lang === 'zh' ? '实时引脚映射' : 'Live pin mapping')}</span>
      </div>
      ${tabs}
    </div>
    <div class="hero-media-frame">
      <picture class="hero-poster-picture">
        <source srcset="/media/hero-poster-phone.webp" media="(max-width: 640px)" type="image/webp" />
        <img class="hero-poster-img" src="/media/hero-poster.webp" alt="${esc(aria)}" width="960" height="600" decoding="async" fetchpriority="high" />
      </picture>
      <video
        class="hero-video"
        muted
        playsinline
        loop
        autoplay
        preload="none"
        poster="/media/hero-poster.webp"
        width="960"
        height="600"
        aria-label="${esc(aria)}"
      >
        <source data-src-desktop="/media/hero-desktop.webm" data-src-phone="/media/hero-phone.webm" type="video/webm" />
        <source data-src-desktop="/media/hero-desktop.mp4" data-src-phone="/media/hero-phone.mp4" type="video/mp4" />
      </video>
      <div class="hero-media-vignette" aria-hidden="true"></div>
      <div class="hero-overlays" data-hero-overlays>${renderOverlayMarkup(spec, lang)}</div>
    </div>
    <div class="stage-code-bar" data-hero-code>
      <code class="stage-code-line">${spec.solidityCallHtml}</code>
      <span class="stage-result-pill">${esc(spec.resultBadge)}</span>
    </div>`
}

/** Hydrates the 3D hero processor stage: handles preset switching, EN/中文 sync, responsive video sources, reduced-motion, and offscreen pausing. */
export function mountCircuitStage(host: HTMLElement, specs: CircuitDiagramSpec[] = HERO_CIRCUITS): () => void {
  if (!specs.length) return () => {}
  let index = 0
  let lang: UILang = getLang()
  let inView = true
  let tabHidden = typeof document !== 'undefined' ? document.hidden : false

  const reduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const isPhone =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(max-width: 640px)').matches

  // Ensure SSR markup exists (or mount fresh in tests)
  if (!host.querySelector('[data-hero-overlays]')) {
    host.innerHTML = renderHeroStageShell(specs[index]!, lang, specs)
  }

  const video = host.querySelector<HTMLVideoElement>('.hero-video')
  const posterImg = host.querySelector<HTMLImageElement>('.hero-poster-img')

  if (video) {
    if (isPhone) {
      video.poster = '/media/hero-poster-phone.webp'
    }
    if (reduced) {
      video.removeAttribute('autoplay')
      video.preload = 'none'
      try {
        video.pause()
      } catch {
        // jsdom does not implement HTMLMediaElement.pause
      }
      host.classList.add('is-static')
    } else {
      // Attach ONLY the viewport-appropriate sources (Chromium ignores <source media> inside <video>)
      let attached = false
      for (const src of video.querySelectorAll<HTMLSourceElement>('source[data-src-desktop]')) {
        const chosen = isPhone ? src.dataset.srcPhone : src.dataset.srcDesktop
        if (chosen && src.getAttribute('src') !== chosen) {
          src.src = chosen
          attached = true
        }
      }
      video.preload = 'auto'
      video.addEventListener('error', () => host.classList.add('is-static'))
      video.addEventListener('playing', () => host.classList.add('is-playing'))
      if (attached) {
        try {
          video.load()
        } catch {
          // ignore jsdom
        }
      }
    }
  }

  const syncPlayback = () => {
    const paused = reduced || !inView || tabHidden
    host.classList.toggle('is-paused', paused)
    if (!video || reduced) return
    try {
      if (paused) {
        video.pause()
      } else {
        const p = video.play()
        if (p && typeof p.catch === 'function') p.catch(() => {})
      }
    } catch {
      // ignore jsdom media errors
    }
  }

  const updateOverlays = () => {
    const spec = specs[index]!
    const aria = lang === 'zh' ? spec.ariaLabelZh : spec.ariaLabel

    const titleSpan = host.querySelector<HTMLElement>('.stage-title span:last-child')
    if (titleSpan) titleSpan.textContent = lang === 'zh' ? '实时引脚映射' : 'Live pin mapping'

    const tabsWrap = host.querySelector<HTMLElement>('.stage-tabs')
    if (tabsWrap) {
      tabsWrap.setAttribute('aria-label', lang === 'zh' ? '切换示例电路' : 'Switch example circuit')
      tabsWrap.querySelectorAll<HTMLButtonElement>('[data-ckt-idx]').forEach((btn) => {
        const i = Number(btn.dataset.cktIdx)
        const s = specs[i]
        if (!s) return
        btn.setAttribute('aria-pressed', i === index ? 'true' : 'false')
        btn.textContent = lang === 'zh' ? s.tabLabelZh : s.tabLabel
      })
    }

    const overlayHost = host.querySelector<HTMLElement>('[data-hero-overlays]')
    if (overlayHost) overlayHost.innerHTML = renderOverlayMarkup(spec, lang)

    const codeHost = host.querySelector<HTMLElement>('[data-hero-code]')
    if (codeHost) {
      codeHost.innerHTML = `<code class="stage-code-line">${spec.solidityCallHtml}</code><span class="stage-result-pill">${esc(spec.resultBadge)}</span>`
    }

    if (video) video.setAttribute('aria-label', aria)
    if (posterImg) posterImg.alt = aria
  }

  // Sync subtle active-phase highlight with the 8.0s 3D processor loop
  let rafId = 0
  const tickPhase = () => {
    if (video && !reduced && !video.paused && video.duration > 0) {
      const t = (video.currentTime % video.duration) / video.duration
      const phase = t < 0.28 ? 'in' : t < 0.64 ? 'die' : 'out'
      if (host.dataset.phase !== phase) host.dataset.phase = phase
    }
    if (!reduced && !tabHidden && inView) {
      rafId = requestAnimationFrame(tickPhase)
    } else {
      rafId = 0
    }
  }

  const startPhaseLoop = () => {
    if (!reduced && !rafId && typeof requestAnimationFrame !== 'undefined') {
      rafId = requestAnimationFrame(tickPhase)
    }
  }

  const onClick = (e: Event) => {
    const btn = (e.target as Element | null)?.closest<HTMLButtonElement>('[data-ckt-idx]')
    if (!btn) return
    const next = Number(btn.dataset.cktIdx)
    if (Number.isInteger(next) && next >= 0 && next < specs.length && next !== index) {
      index = next
      updateOverlays()
    }
  }

  const onVis = () => {
    tabHidden = document.hidden
    syncPlayback()
    if (!tabHidden && inView) startPhaseLoop()
  }

  host.addEventListener('click', onClick)
  document.addEventListener('visibilitychange', onVis)

  let io: IntersectionObserver | null = null
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver(
      (entries) => {
        inView = entries.some((entry) => entry.isIntersecting)
        syncPlayback()
        if (inView && !tabHidden) startPhaseLoop()
      },
      { threshold: 0.05 },
    )
    io.observe(host)
  }

  const unsub = subscribeLang((nextLang) => {
    lang = nextLang
    updateOverlays()
  })

  updateOverlays()
  syncPlayback()
  startPhaseLoop()

  return () => {
    host.removeEventListener('click', onClick)
    document.removeEventListener('visibilitychange', onVis)
    io?.disconnect()
    if (rafId && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(rafId)
    unsub()
  }
}
