// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { getLang, initI18n, LANG_STORAGE_KEY, setLang } from '../web/i18n.ts'
import { HERO_CIRCUITS, mountCircuitStage } from '../web/motion/circuit.ts'
import { fillPage } from '../web/parts.ts'

const read = (p: string) => readFileSync(p, 'utf8')
const loadPage = (file: string) => {
  const html = fillPage(read(`web${file}`), file, read)
  document.documentElement.innerHTML = html.replace(/^<!doctype html>\s*<html[^>]*>/i, '').replace(/<\/html>\s*$/i, '')
  document.documentElement.lang = 'en'
}

beforeEach(() => {
  localStorage.clear()
  setLang('en')
})

afterEach(() => {
  localStorage.clear()
  setLang('en')
})

describe('i18n static pages & @p_inout metadata', () => {
  it('includes @p_inout links in header and footer and twitter meta tags in head', () => {
    loadPage('/index.html')
    const headerX = document.querySelector<HTMLAnchorElement>('header a[href="https://x.com/p_inout"]')
    const footerX = document.querySelector<HTMLAnchorElement>('footer a[href="https://x.com/p_inout"]')
    expect(headerX).toBeTruthy()
    expect(headerX?.target).toBe('_blank')
    expect(headerX?.rel).toContain('noopener')
    expect(footerX).toBeTruthy()
    expect(footerX?.target).toBe('_blank')
    expect(footerX?.rel).toContain('noopener')
    expect(document.querySelector('meta[name="twitter:site"]')?.getAttribute('content')).toBe('@p_inout')
    expect(document.querySelector('meta[name="twitter:creator"]')?.getAttribute('content')).toBe('@p_inout')
  })

  it('defaults to English regardless of navigator.language', () => {
    Object.defineProperty(navigator, 'language', { value: 'zh-CN', configurable: true })
    loadPage('/index.html')
    expect(initI18n(document, '')).toBe('en')
    expect(getLang()).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    expect(document.querySelector('h1')?.textContent).toContain('Call any TapeOut circuit')
  })

  it('selects zh from ?lang=zh, persists to localStorage, and translates landing/header/footer', () => {
    loadPage('/index.html')
    const origTitle = document.title
    const origH1 = document.querySelector('h1')!.innerHTML
    const origNav = [...document.querySelectorAll('header nav a')].map((a) => a.textContent)
    const origGasHead = [...document.querySelectorAll('.gas thead th')].map((th) => th.textContent)

    expect(initI18n(document, '?lang=zh')).toBe('zh')
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe('zh')
    expect(document.documentElement.lang).toBe('zh-CN')
    expect(document.title).toContain('Solidity')
    expect(document.title).toContain('电路')
    expect(document.querySelector('h1')?.textContent).toContain('TapeOut 电路')
    expect([...document.querySelectorAll('header nav a')].map((a) => a.textContent)).toEqual(['首页', '生成器', '玩电路', '检查', '文档'])
    expect([...document.querySelectorAll('.gas thead th')].map((th) => th.textContent)).toEqual(['电路', '实时模式', '编译模式', '节省 Gas'])
    expect(document.querySelector('#live table th')?.textContent).toContain('电路 #')
    expect(document.querySelector('footer p')?.textContent).toContain('非官方社区工具')
    expect(document.querySelector('[data-lang-btn="zh"]')?.getAttribute('aria-pressed')).toBe('true')
    expect(document.querySelector('[data-lang-btn="en"]')?.getAttribute('aria-pressed')).toBe('false')

    // Click EN toggle button to swap back to exact original English
    document.querySelector<HTMLButtonElement>('[data-lang-btn="en"]')!.click()
    expect(getLang()).toBe('en')
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe('en')
    expect(document.documentElement.lang).toBe('en')
    expect(document.title).toBe(origTitle)
    expect(document.querySelector('h1')!.innerHTML).toBe(origH1)
    expect([...document.querySelectorAll('header nav a')].map((a) => a.textContent)).toEqual(origNav)
    expect([...document.querySelectorAll('.gas thead th')].map((th) => th.textContent)).toEqual(origGasHead)
  })

  it('persists toggle selection across reloads via localStorage pinout.lang', () => {
    loadPage('/docs/index.html')
    initI18n(document, '')
    document.querySelector<HTMLButtonElement>('[data-lang-btn="zh"]')!.click()
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe('zh')
    expect(document.querySelector('article h1')?.textContent).toBe('快速开始')
    expect(document.querySelector('.pager .next')?.textContent).toContain('下一页')

    // Simulate reload on another page with no query param
    loadPage('/docs/cli.html')
    expect(initI18n(document, '')).toBe('zh')
    expect(document.documentElement.lang).toBe('zh-CN')
    expect(document.querySelector('article h1')?.textContent).toBe('命令行')
    expect(document.querySelector('.copy')?.textContent).toBe('复制')
  })

  it('switches hero circuit stage presets and syncs with language toggle', () => {
    loadPage('/index.html')
    initI18n(document, '')
    const stage = document.querySelector<HTMLElement>('[data-circuit-stage]')!
    const unmount = mountCircuitStage(stage, HERO_CIRCUITS)
    expect(stage.textContent).toContain('Adder16')
    expect(stage.textContent).toContain('1545')

    stage.querySelector<HTMLButtonElement>('[data-ckt-idx="1"]')!.click()
    expect(stage.textContent).toContain('RateLimiter')
    expect(stage.textContent).toContain('allow: true, remaining: 2')
    expect(stage.textContent).toContain('remaining')
    expect(stage.textContent).toContain('hex"05"')
    expect(stage.textContent).toContain('MEMORY · used: 0 → 1')

    document.querySelector<HTMLButtonElement>('[data-lang-btn="zh"]')!.click()
    expect(stage.textContent).toContain('实时引脚映射')
    expect(stage.textContent).toContain('限流器')
    unmount()
  })
})
