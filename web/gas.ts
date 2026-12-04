// Gas chart: scale switch, first-view animation and an optional fresh measurement.
import { barStyle, n, ratio, type GasRow } from './parts.ts'

export function setScale(scale: string) {
  document.getElementById('chart')!.dataset.scale = scale
}

export function showRow(r: Pick<GasRow, 'dir' | 'live' | 'compiled'>) {
  const [item, row] = document.querySelectorAll(`[data-row="${r.dir}"]`)
  for (const k of ['live', 'compiled'] as const) {
    const bar = item!.querySelector<HTMLElement>(`.bar.${k}`)!
    bar.style.cssText = barStyle(r[k])
    bar.querySelector('b')!.textContent = n(r[k])
  }
  item!.querySelector('.ratio b')!.textContent = ratio(r)
  const cells = row!.querySelectorAll('td')
  ;[n(r.live), n(r.compiled), ratio(r)].forEach((t, i) => (cells[i + 1]!.textContent = t))
}

export function mountGas() {
  const chart = document.getElementById('chart')!
  chart.querySelectorAll<HTMLInputElement>('[name=scale]').forEach((r) => r.addEventListener('change', () => setScale(r.value)))
  const button = document.getElementById('remeasure') as HTMLButtonElement
  const caption = document.getElementById('gas-caption')!
  caption.setAttribute('role', 'status')
  button.addEventListener('click', async () => {
    button.disabled = true
    chart.classList.add('busy')
    const was = caption.textContent
    try {
      caption.textContent = 'Running all four circuits on current X Layer state…'
      const { remeasure } = await import('./remeasure.ts')
      const { rows, block } = await remeasure()
      rows.forEach(showRow)
      caption.textContent = `Measured on X Layer block ${n(block)}, just now. Every sampled answer matched.`
    } catch (e) {
      console.warn(e)
      caption.textContent = `X Layer did not answer, so these are the saved numbers. ${was}`
    }
    chart.classList.remove('busy')
    button.disabled = false
  })
}
