export type UILang = 'en' | 'zh'

export const LANG_STORAGE_KEY = 'pinout.lang'

let currentLang: UILang = 'en'
const listeners = new Set<(lang: UILang) => void>()
const boundDocs = new WeakSet<Document>()

function isLang(v: string | null | undefined): v is UILang {
  return v === 'en' || v === 'zh'
}

function readStoredLang(): UILang | null {
  try {
    const v = localStorage.getItem(LANG_STORAGE_KEY)
    return isLang(v) ? v : null
  } catch {
    return null
  }
}

function saveLang(lang: UILang): void {
  try {
    localStorage.setItem(LANG_STORAGE_KEY, lang)
  } catch {
    /* storage may be unavailable or full */
  }
}

/** Priority: ?lang=zh|en (persisted) > saved localStorage > 'en'. Never auto-detects navigator.language. */
export function resolveLang(search: string = typeof location !== 'undefined' ? location.search : ''): UILang {
  const q = new URLSearchParams(search).get('lang')
  if (isLang(q)) {
    saveLang(q)
    return q
  }
  return readStoredLang() ?? 'en'
}

export function getLang(): UILang {
  return currentLang
}

export function subscribeLang(fn: (lang: UILang) => void): () => void {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function applyDomTranslations(lang: UILang, doc: Document = document): void {
  doc.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'

  for (const el of doc.querySelectorAll<HTMLElement>('[data-zh]')) {
    if (el.dataset.en === undefined) el.dataset.en = el.textContent ?? ''
    el.textContent = lang === 'zh' ? (el.dataset.zh ?? el.dataset.en) : el.dataset.en
  }

  for (const el of doc.querySelectorAll<HTMLElement>('[data-zh-html]')) {
    if (el.dataset.enHtml === undefined) el.dataset.enHtml = el.innerHTML
    el.innerHTML = lang === 'zh' ? (el.dataset.zhHtml ?? el.dataset.enHtml) : el.dataset.enHtml
  }

  for (const el of doc.querySelectorAll<HTMLElement>('[data-zh-aria-label]')) {
    if (el.dataset.enAriaLabel === undefined) el.dataset.enAriaLabel = el.getAttribute('aria-label') ?? ''
    el.setAttribute('aria-label', lang === 'zh' ? (el.dataset.zhAriaLabel ?? el.dataset.enAriaLabel) : el.dataset.enAriaLabel)
  }

  for (const el of doc.querySelectorAll<HTMLElement>('[data-zh-title]')) {
    if (el.dataset.enTitle === undefined) el.dataset.enTitle = el.getAttribute('title') ?? ''
    el.setAttribute('title', lang === 'zh' ? (el.dataset.zhTitle ?? el.dataset.enTitle) : el.dataset.enTitle)
  }

  for (const el of doc.querySelectorAll<HTMLElement>('[data-zh-placeholder]')) {
    if (el.dataset.enPlaceholder === undefined) el.dataset.enPlaceholder = el.getAttribute('placeholder') ?? ''
    el.setAttribute('placeholder', lang === 'zh' ? (el.dataset.zhPlaceholder ?? el.dataset.enPlaceholder) : el.dataset.enPlaceholder)
  }

  for (const el of doc.querySelectorAll<HTMLElement>('[data-zh-content]')) {
    if (el.dataset.enContent === undefined) el.dataset.enContent = el.getAttribute('content') ?? ''
    el.setAttribute('content', lang === 'zh' ? (el.dataset.zhContent ?? el.dataset.enContent) : el.dataset.enContent)
  }

  for (const btn of doc.querySelectorAll<HTMLButtonElement>('[data-lang-btn]')) {
    btn.setAttribute('aria-pressed', btn.dataset.langBtn === lang ? 'true' : 'false')
  }
}

export function setLang(lang: UILang, doc: Document = document): void {
  currentLang = lang
  saveLang(lang)
  // Keep an explicit ?lang= in the address bar in step with the choice, so a reload or shared link agrees.
  if (doc === document && typeof location !== 'undefined' && typeof history !== 'undefined') {
    const url = new URL(location.href)
    if (url.searchParams.has('lang')) {
      url.searchParams.set('lang', lang)
      history.replaceState(history.state, '', url.pathname + url.search + url.hash)
    }
  }
  applyDomTranslations(lang, doc)
  for (const fn of listeners) fn(lang)
}

export function initI18n(doc: Document = document, search?: string): UILang {
  const lang = resolveLang(search)
  currentLang = lang
  applyDomTranslations(lang, doc)

  if (!boundDocs.has(doc)) {
    boundDocs.add(doc)
    doc.addEventListener('click', (e) => {
      const target = e.target as Element | null
      const btn = target?.closest<HTMLButtonElement>('[data-lang-btn]')
      const next = btn?.dataset.langBtn
      if (isLang(next)) setLang(next, doc)
    })
  }

  for (const fn of listeners) fn(lang)
  return lang
}
