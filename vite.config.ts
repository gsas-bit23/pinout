import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import preact from '@preact/preset-vite'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

const read = (p: string) => readFileSync(resolve(import.meta.dirname, p), 'utf8')
const n = (x: number) => x.toLocaleString('en')

/** Fills shared page parts and the measured gas table into the static HTML. */
function partials(): Plugin {
  const gasRows = () =>
    JSON.parse(read('data/gas.json'))
      .rows.map(
        (r: any) => `<tr>
  <th scope="row"><a href="/app/?p=${r.processor}&amp;c=${r.circuitId}">${r.title}</a><span class="gates">${n(r.gates)} gates</span></th>
  <td><span class="bar live" style="--w:100%"></span>${n(r.live)}</td>
  <td><span class="bar compiled" style="--w:${((100 * r.compiled) / r.live).toFixed(2)}%"></span>${n(r.compiled)}</td>
  <td class="ratio">${Math.round(r.live / r.compiled)}×</td>
</tr>`,
      )
      .join('\n')
  return {
    name: 'partials',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        html
          .replace('<!-- @head -->', () => read('web/partials/head.html'))
          .replace('<!-- @header -->', () => read('web/partials/header.html'))
          .replace('<!-- @footer -->', () => read('web/partials/footer.html'))
          .replace('<!-- @gas-rows -->', gasRows)
          .replaceAll('SITE_HOST', 'pinout-one.vercel.app')
          .replaceAll('@gas-date', () => JSON.parse(read('data/gas.json')).date)
          .replaceAll('@gas-block', () => n(JSON.parse(read('data/gas.json')).block)),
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
