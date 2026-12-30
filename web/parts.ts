// HTML written at build time: shared page parts, measured numbers and highlighted code.
import { highlight, type Lang } from './highlight.ts'
import { HERO_CIRCUITS, renderHeroStageShell } from './motion/circuit.ts'

export const n = (x: number) => x.toLocaleString('en')

export interface NavItem {
  href: string
  label: string
  labelZh: string
}

export interface FooterLink {
  href: string
  label: string
  labelZh?: string
  external?: boolean
}

/** Primary site navigation — add new top-level routes here. */
export const NAV_LINKS: NavItem[] = [
  { href: '/', label: 'Home', labelZh: '首页' },
  { href: '/app/', label: 'Generator', labelZh: '生成器' },
  { href: '/play/', label: 'Play', labelZh: '玩电路' },
  { href: '/check/', label: 'Check', labelZh: '检查' },
  { href: '/docs/', label: 'Docs', labelZh: '文档' },
]

/** Footer navigation links. External links automatically get target="_blank" rel="noopener noreferrer". */
export const FOOTER_LINKS: FooterLink[] = [
  { href: 'https://x.com/p_inout', label: '@p_inout', external: true },
  { href: 'https://github.com/gsas-bit23/pinout', label: 'GitHub', external: true },
  { href: 'https://tapegit.com/repo.html?r=1025.2.222', label: 'TapeGit', external: true },
  { href: 'https://github.com/TapeOutProtocol/TAPs/blob/HEAD/TAPs/TAP-02.md', label: 'TAP-02', external: true },
  { href: 'https://github.com/gsas-bit23/pinout/blob/main/LICENSE', label: 'MIT licence', labelZh: 'MIT 许可证', external: true },
]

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
  `<a href="https://www.oklink.com/xlayer/${kind}/${hash}" target="_blank" rel="noopener noreferrer"><code>${hash.slice(0, 8)}…${hash.slice(-6)}</code></a>`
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
  { path: '/docs/', title: 'Quick start', titleZh: '快速开始', about: 'Turn a live TapeOut circuit into typed Solidity, JavaScript or TypeScript in four steps.', aboutZh: '四步将链上 TapeOut 电路转为强类型 Solidity、JavaScript 或 TypeScript。' },
  { path: '/docs/javascript', title: 'JavaScript & TS', titleZh: 'JavaScript 与 TS', about: 'Call live X Layer circuits from browsers or Node.js with zero extra dependencies.', aboutZh: '零依赖在浏览器或 Node.js 中调用 X Layer 链上电路。' },
  { path: '/docs/share', title: 'Share links', titleZh: '分享电路链接', about: 'Share any X Layer circuit with plain-language pin names and a live runner.', aboutZh: '为任意 X Layer 电路生成携带引脚名称的分享链接。' },
  { path: '/docs/play', title: 'Play mode', titleZh: '玩电路模式', about: 'Flip switches and solve short logic puzzles running on real X Layer circuits.', aboutZh: '拨动开关，破解运行在真实 X Layer 电路上的趣味关卡。' },
  { path: '/docs/check', title: 'Check a circuit', titleZh: '检查电路', about: 'What Pinout checks on any X Layer TapeOut circuit: size, live execution, copies, sub-circuits, and holder.', aboutZh: '了解 Pinout 在检查任意 X Layer TapeOut 电路时展示的各项客观事实与范围说明。' },
  { path: '/docs/cli', title: 'Command line', titleZh: '命令行', about: 'Inspect a TapeOut circuit, generate its library and measure gas from a terminal.', aboutZh: '在终端中查看 TapeOut 电路、生成库并实测 Gas。' },
  { path: '/docs/modes', title: 'Live or compiled', titleZh: '实时与编译模式', about: 'When to call the TapeOut circuit and when to use its compiled copy, and how gas is measured.', aboutZh: '何时调用链上实时电路、何时使用编译副本，以及 Gas 测量方式。' },
  { path: '/docs/memory', title: 'Memory', titleZh: '状态与记忆', about: 'How to keep the state of a TapeOut circuit with latches in your own contract.', aboutZh: '如何在你的合约中保存带锁存器电路的跨拍状态。' },
  { path: '/docs/live', title: 'Circuit 1023', titleZh: '电路 1023', about: 'The rate limiter and vault we deployed on X Layer mainnet, with every transaction.', aboutZh: '已部署到 X Layer 主网的限流器电路与金库合约，含完整交易记录。' },
  { path: '/docs/pins', title: 'Pins and packing', titleZh: '引脚与打包', about: 'The pins.json format, and how TAP-02 packs bits into bytes.', aboutZh: 'pins.json 格式规范，以及 TAP-02 的位打包规则。' },
  { path: '/docs/limits', title: 'Limits and safety', titleZh: '限制与安全', about: 'Size limits, and what to check before you deploy generated code.', aboutZh: '规模上限，以及部署生成代码前的安全检查清单。' },
]

/** All built multi-page routes. Add new pages here and in vite.config.ts automatically picks them up. */
export const PAGES = ['/', '/app/', '/c/', '/play/', '/check/', '/404', ...DOCS.map((d) => d.path)]

const renderNavLinks = (section: string, path: string) =>
  NAV_LINKS.map((item) => {
    const current = item.href === section ? ` aria-current="${section === path ? 'page' : 'true'}"` : ''
    return `<a href="${item.href}"${current} data-zh="${item.labelZh}">${item.label}</a>`
  }).join('')

const renderFooterLinks = () =>
  FOOTER_LINKS.map((link) => {
    const ext = link.external ? ' target="_blank" rel="noopener noreferrer"' : ''
    const zh = link.labelZh ? ` data-zh="${link.labelZh}"` : ''
    return `<a href="${link.href}"${ext}${zh}>${link.label}</a>`
  }).join('')

const heroCircuitPrerender = () => renderHeroStageShell(HERO_CIRCUITS[0]!, 'en', HERO_CIRCUITS)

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
<meta name="description" content="${d.about}" data-zh-content="${d.aboutZh}" />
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
    header: () => read('web/partials/header.html').replace('<!-- @nav-links -->', renderNavLinks(section, path)),
    footer: () => read('web/partials/footer.html').replace('<!-- @footer-links -->', renderFooterLinks()),
    'docs-head': () => docsHead(path),
    'docs-nav': () => docsNav(path),
    'docs-pager': () => docsPager(path),
    live: () => liveTable(json('deployments/xlayer.json')),
    tapeout: () => tapeoutTable(json('deployments/xlayer.json')),
    'gas-table': () => gasTable(gas.rows),
    'hero-circuit': () => heroCircuitPrerender(),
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
