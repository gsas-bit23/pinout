// HTML written at build time: shared page parts, measured numbers and highlighted code.
import { highlight, type Lang } from './highlight.ts'

export const n = (x: number) => x.toLocaleString('en')

export interface GasRow {
  title: string
  processor: number
  circuitId: string
  live: number
  compiled: number
}
const ratio = (r: GasRow) => Math.round(r.live / r.compiled)

const GAS_TITLE_ZH: Record<string, string> = {
  'Seven-segment decoder': '七段数码管译码器',
  '8 × 8-bit multiplier': '8 × 8 位乘法器',
  '16-bit adder': '16 位加法器',
  'Rate limiter': '限流器',
  'Counter with memory': '带记忆计数器',
}

/** The smallest and largest saving, such as "53–198×". */
export function gasRange(rows: GasRow[]) {
  const all = rows.map(ratio)
  return `${Math.min(...all)}–${Math.max(...all)}×`
}

/** One row per circuit. The bar is the live call, and its bright part is compiled mode. */
export const gasTable = (rows: GasRow[]) => `<table class="data gas">
<thead><tr><th scope="col" data-zh="电路">Circuit</th><th scope="col" data-zh="实时模式">Live</th><th scope="col" data-zh="编译模式">Compiled</th><th scope="col" data-zh="节省 Gas">Less gas</th></tr></thead>
<tbody>${rows
  .map((r) => {
    const zh = GAS_TITLE_ZH[r.title]
    const zhAttr = zh ? ` data-zh="${zh}"` : ''
    return `<tr>
<th scope="row"><a href="/app/?p=${r.processor}&amp;c=${r.circuitId}"${zhAttr}>${r.title}</a><span class="bar"><i style="width:${((100 * r.compiled) / r.live).toFixed(2)}%"></i></span></th>
<td>${n(r.live)}</td><td>${n(r.compiled)}</td><td>${ratio(r)}×</td></tr>`
  })
  .join('')}</tbody></table>`

export interface Tapeout {
  processor: string
  processorNumber: number
  circuitId: string
  mintNandTx: string
  mintLatchTx: string
  tapeoutTx: string
  vault: string
  vaultTx: string
  totalCostOkb: string
}

const explorer = (kind: 'tx' | 'address', hash: string) =>
  `<a href="https://www.oklink.com/xlayer/${kind}/${hash}"><code>${hash.slice(0, 8)}…${hash.slice(-6)}</code></a>`
const factTable = (rows: [string, string, string][]) =>
  `<table class="data"><tbody>${rows.map(([name, zh, v]) => `<tr><th scope="row" data-zh="${zh}">${name}</th><td>${v}</td></tr>`).join('')}</tbody></table>`

/** The short version, for the landing page. */
export const liveTable = (t: Tapeout) =>
  factTable([
    [`Circuit #${t.circuitId}`, `电路 #${t.circuitId}`, explorer('tx', t.tapeoutTx)],
    ['Vault', '金库', explorer('address', t.vault)],
    [`Processor ${t.processorNumber}`, `处理器 ${t.processorNumber}`, explorer('address', t.processor)],
  ])

/** Everything that is on X Layer mainnet, for the docs. */
export const tapeoutTable = (t: Tapeout) =>
  factTable([
    [`Processor ${t.processorNumber}`, `处理器 ${t.processorNumber}`, explorer('address', t.processor)],
    ['Mint 24 NAND', '铸造 24 个 NAND', explorer('tx', t.mintNandTx)],
    ['Mint 2 LATCH', '铸造 2 个 LATCH', explorer('tx', t.mintLatchTx)],
    [`Tape out circuit #${t.circuitId}`, `流片电路 #${t.circuitId}`, explorer('tx', t.tapeoutTx)],
    ['Deploy the vault', '部署金库', explorer('tx', t.vaultTx)],
    ['Vault contract', '金库合约', explorer('address', t.vault)],
    ['Total cost', '总费用', `${t.totalCostOkb} OKB`],
  ])

export const DOCS = [
  { path: '/docs/', title: 'Quick start', titleZh: '快速开始', about: 'Turn a live TapeOut circuit into a typed Solidity library in four steps.' },
  { path: '/docs/cli', title: 'Command line', titleZh: '命令行', about: 'Inspect a TapeOut circuit, generate its library and measure gas from a terminal.' },
  { path: '/docs/modes', title: 'Live or compiled', titleZh: '实时与编译模式', about: 'When to call the TapeOut circuit and when to use its compiled copy, and how gas is measured.' },
  { path: '/docs/memory', title: 'Memory', titleZh: '状态与记忆', about: 'How to keep the state of a TapeOut circuit with latches in your own contract.' },
  { path: '/docs/live', title: 'Circuit 1023', titleZh: '电路 1023', about: 'The rate limiter and vault we deployed on X Layer mainnet, with every transaction.' },
  { path: '/docs/pins', title: 'Pins and packing', titleZh: '引脚与打包', about: 'The pins.json format, and how TAP-02 packs bits into bytes.' },
  { path: '/docs/limits', title: 'Limits and safety', titleZh: '限制与安全', about: 'Size limits, and what to check before you deploy generated code.' },
]

const docsNav = (path: string) => {
  const links = DOCS.map(
    (d) => `<a href="${d.path}"${d.path === path ? ' aria-current="page"' : ''} data-zh="${d.titleZh}">${d.title}</a>`,
  ).join('')
  return `<aside class="side"><nav aria-label="Docs" data-zh-aria-label="文档导航">${links}</nav></aside>`
}

const docsPager = (path: string) => {
  const i = DOCS.findIndex((d) => d.path === path)
  const card = (d: (typeof DOCS)[number] | undefined, label: string, labelZh: string, cls: string) =>
    d ? `<a class="${cls}" href="${d.path}" data-zh-html="<span>${labelZh}</span>${d.titleZh}"><span>${label}</span>${d.title}</a>` : ''
  return `<nav class="pager" aria-label="Previous and next" data-zh-aria-label="上下页导航">${card(DOCS[i - 1], '← Previous', '← 上一页', 'prev')}${card(DOCS[i + 1], 'Next →', '下一页 →', 'next')}</nav>`
}

const docsHead = (path: string) => {
  const d = DOCS.find((x) => x.path === path)!
  return `<title data-zh="${d.titleZh} | Pinout 文档">${d.title} | Pinout docs</title>
<meta name="description" content="${d.about}" />
<meta property="og:title" content="${d.title} | Pinout docs" />
<meta property="og:description" content="${d.about}" />
<link rel="canonical" href="https://SITE_HOST${d.path}" />`
}

/** Fills one page. `file` is its path inside web/, such as /docs/cli.html. */
export function fillPage(html: string, file: string, read: (path: string) => string): string {
  const json = (p: string) => JSON.parse(read(p))
  const path = file.replace(/(index)?\.html$/, '')
  const gas = json('data/gas.json')
  const checks = json('data/checks.json')
  const section = path.startsWith('/docs/') ? '/docs/' : path
  const parts: Record<string, () => string> = {
    head: () => read('web/partials/head.html'),
    header: () => read('web/partials/header.html').replace(`<a href="${section}"`, `<a href="${section}" aria-current="${section === path ? 'page' : 'true'}"`),
    footer: () => read('web/partials/footer.html'),
    'docs-head': () => docsHead(path),
    'docs-nav': () => docsNav(path),
    'docs-pager': () => docsPager(path),
    live: () => liveTable(json('deployments/xlayer.json')),
    tapeout: () => tapeoutTable(json('deployments/xlayer.json')),
    'gas-table': () => gasTable(gas.rows),
  }
  return html
    .replace(/<!-- @([a-z-]+) -->/g, (m, key) => parts[key]?.() ?? m)
    .replace(
      /<pre data-lang="(\w+)"><code>([\s\S]*?)<\/code><\/pre>/g,
      (_, lang: Lang, code) => `<div class="snippet"><pre tabindex="0"><code>${highlight(code, lang)}</code></pre><button type="button" class="copy" data-zh="复制">Copy</button></div>`,
    )
    .replaceAll('SITE_HOST', 'pinout-one.vercel.app')
    .replaceAll('@gas-date', gas.date)
    .replaceAll('@gas-block', n(gas.block))
    .replaceAll('@gas-range', gasRange(gas.rows))
    .replaceAll('@tests', String(checks.vitest + checks.foundry))
    .replaceAll('@live-circuits', checks.liveCircuits)
}
