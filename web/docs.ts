import { copyText } from './tabs.ts'

for (const box of document.querySelectorAll<HTMLElement>('.snippet')) {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = 'copy'
  b.textContent = 'Copy'
  b.addEventListener('click', () => copyText(b, box.querySelector('pre')!.textContent!))
  box.append(b)
}

// Mark the section being read in the side menu.
const links = [...document.querySelectorAll<HTMLAnchorElement>('.docs > nav a')]
const heads = links.map((a) => document.querySelector(a.hash)!)
const mark = () => {
  const i = Math.max(0, heads.findLastIndex((h) => h.getBoundingClientRect().top < 160))
  links.forEach((a, k) => (k === i ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')))
}
addEventListener('scroll', mark, { passive: true })
mark()
