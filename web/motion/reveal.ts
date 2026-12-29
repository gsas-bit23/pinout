/** Smooth scroll reveals + lazy viewport-driven 3D video loader respecting prefers-reduced-motion. */
export function initMotion(): void {
  const reduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const reveals = [...document.querySelectorAll<HTMLElement>('.reveal')]
  if (reduced || typeof IntersectionObserver === 'undefined') {
    for (const el of reveals) el.classList.add('is-visible')
    // Under reduced motion, keep all lazy videos static on their crisp 3D posters
    for (const vid of document.querySelectorAll<HTMLVideoElement>('video[data-lazy-video]')) {
      vid.removeAttribute('autoplay')
      vid.preload = 'none'
      vid.closest('.media-3d')?.classList.add('is-static')
    }
    return
  }

  document.documentElement.classList.add('has-motion')

  const revealIo = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible')
          revealIo.unobserve(entry.target)
        }
      }
    },
    { threshold: 0.1, rootMargin: '0px 0px -24px 0px' },
  )

  for (const el of reveals) {
    const rect = el.getBoundingClientRect()
    if (rect.top < window.innerHeight * 0.94) {
      el.classList.add('is-visible')
    } else {
      revealIo.observe(el)
    }
  }

  // Lazy-load and play below-the-fold 3D videos only when near viewport, pause when offscreen or hidden
  const lazyVideos = [...document.querySelectorAll<HTMLVideoElement>('video[data-lazy-video]')]
  if (!lazyVideos.length) return

  const active = new Map<HTMLVideoElement, boolean>()

  const hydrateSources = (vid: HTMLVideoElement) => {
    if (vid.dataset.loaded === '1') return
    vid.dataset.loaded = '1'
    let changed = false
    for (const src of vid.querySelectorAll<HTMLSourceElement>('source[data-src]')) {
      src.src = src.dataset.src!
      src.removeAttribute('data-src')
      changed = true
    }
    vid.addEventListener('playing', () => vid.closest('.media-3d')?.classList.add('is-playing'), { once: true })
    vid.addEventListener('error', () => vid.closest('.media-3d')?.classList.add('is-static'), { once: true })
    if (changed) {
      try {
        vid.load()
      } catch {
        // ignore jsdom
      }
    }
  }

  const syncVideo = (vid: HTMLVideoElement) => {
    const visible = active.get(vid) ?? false
    try {
      if (visible && !document.hidden) {
        hydrateSources(vid)
        const p = vid.play()
        if (p && typeof p.catch === 'function') p.catch(() => {})
      } else if (vid.dataset.loaded === '1') {
        vid.pause()
      }
    } catch {
      // ignore jsdom
    }
  }

  const loadIo = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const vid = entry.target as HTMLVideoElement
        active.set(vid, entry.isIntersecting)
        syncVideo(vid)
      }
    },
    { rootMargin: '220px 0px', threshold: 0.01 },
  )

  for (const vid of lazyVideos) loadIo.observe(vid)

  document.addEventListener('visibilitychange', () => {
    for (const vid of lazyVideos) syncVideo(vid)
  })
}
