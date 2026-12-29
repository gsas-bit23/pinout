import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import preact from '@preact/preset-vite'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { fillPage, PAGES } from './web/parts.ts'

const read = (p: string) => readFileSync(resolve(import.meta.dirname, p), 'utf8')
const pages = PAGES.map((p) => `web${p}${p.endsWith('/') ? 'index' : ''}.html`)

const partials: Plugin = {
  name: 'partials',
  transformIndexHtml: { order: 'pre', handler: (html, page) => fillPage(html, page.path, read) },
}

export default defineConfig({
  root: 'web',
  publicDir: '../public',
  plugins: [preact(), partials],
  build: {
    outDir: '../web-dist',
    emptyOutDir: true,
    rollupOptions: { input: pages.map((p) => resolve(import.meta.dirname, p)) },
  },
  test: { root: '.', include: ['test/**/*.test.{ts,tsx}'], testTimeout: 90_000, fileParallelism: false },
})
