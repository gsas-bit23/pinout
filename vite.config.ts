import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import preact from '@preact/preset-vite'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { highlight } from './web/highlight.ts'
import { codeTabs, gasChart, gasTable, n, pins, probe, samples, tapeoutTable } from './web/parts.ts'

const read = (p: string) => readFileSync(resolve(import.meta.dirname, p), 'utf8')

/** Fills shared page parts, measured numbers and highlighted code into the static HTML. */
function partials(): Plugin {
  const json = (p: string) => JSON.parse(read(p))
  return {
    name: 'partials',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const gas = json('data/gas.json')
        const checks = json('data/checks.json')
        const fill: Record<string, () => string> = {
          head: () => read('web/partials/head.html'),
          header: () => read('web/partials/header.html'),
          footer: () => read('web/partials/footer.html'),
          'pins-in': () => pins(32, 0x01590fffn, '32 input pins'),
          'pins-out': () => pins(17, 4440n, '17 output pins'),
          probe,
          'limiter-in': () => pins(2, 0n, '2 input pins: call and newWindow'),
          'limiter-out': () => pins(3, 6n, '3 output pins: allow and remaining'),
          tapeout: () => tapeoutTable(json('deployments/xlayer.json')),
          'gas-chart': () => gasChart(gas.rows),
          'gas-table': () => gasTable(gas.rows),
          code: () => codeTabs(samples(read)),
        }
        return html
          .replace(/<!-- @([a-z-]+) -->/g, (m, key) => fill[key]?.() ?? m)
          .replace(/<!-- @use (.+?) -->/g, (_, code) => highlight(code, 'sol'))
          .replace(/<pre data-lang="(\w+)"><code>([\s\S]*?)<\/code><\/pre>/g, (_, lang, code) => `<div class="snippet"><pre tabindex="0"><code>${highlight(code, lang)}</code></pre></div>`)
          .replaceAll('SITE_HOST', 'pinout-one.vercel.app')
          .replaceAll('@gas-date', gas.date)
          .replaceAll('@gas-block', n(gas.block))
          .replaceAll('@vitest', checks.vitest)
          .replaceAll('@foundry', checks.foundry)
          .replaceAll('@live-circuits', checks.liveCircuits)
          .replaceAll('@version', json('package.json').version)
      },
    },
  }
}

export default defineConfig({
  root: 'web',
  publicDir: '../public',
  plugins: [preact(), partials()],
  build: {
    outDir: '../web-dist',
    emptyOutDir: true,
    rollupOptions: {
      input: ['index', 'app/index', 'docs/index', '404'].map((p) => resolve(import.meta.dirname, `web/${p}.html`)),
    },
  },
  test: { root: '.', include: ['test/**/*.test.{ts,tsx}'], testTimeout: 90_000, fileParallelism: false },
})
