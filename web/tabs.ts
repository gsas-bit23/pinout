/** Arrow keys, Home and End move between tabs; each tab shows its own panel. */
export function wireTabs(root: ParentNode, onChange: (index: number) => void = () => {}) {
  const tabs = [...root.querySelectorAll<HTMLElement>('[role=tab]')]
  const show = (i: number) => {
    tabs.forEach((t, k) => {
      t.setAttribute('aria-selected', String(k === i))
      t.tabIndex = k === i ? 0 : -1
      document.getElementById(t.getAttribute('aria-controls')!)!.hidden = k !== i
    })
    onChange(i)
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => show(i))
    t.addEventListener('keydown', (e) => {
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key]
      if (to === undefined) return
      e.preventDefault()
      const next = (to + tabs.length) % tabs.length
      show(next)
      tabs[next]!.focus()
    })
  })
}

export async function copyText(button: HTMLElement, text: string) {
  const was = button.innerHTML
  let said = 'Copied'
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    said = 'Blocked'
  }
  button.textContent = said
  setTimeout(() => (button.innerHTML = was), 1800)
}
