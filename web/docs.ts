import { copyText } from './copy.ts'
import { initI18n } from './i18n.ts'

initI18n()

// The docs used to be one page. Send its old section links to the right place.
const MOVED: Record<string, string> = { cli: 'cli', modes: 'modes', gas: 'modes#gas', memory: 'memory', live: 'live', profile: 'pins', packing: 'pins#packing', limits: 'limits', safety: 'limits#safety' }
const moved = location.pathname === '/docs/' && MOVED[location.hash.slice(1)]
if (moved) location.replace(`/docs/${moved}`)

for (const b of document.querySelectorAll<HTMLElement>('.copy')) b.addEventListener('click', () => copyText(b, b.previousElementSibling!.textContent!))

// On phones the section list scrolls sideways. Bring the open page into view.
const here = document.querySelector<HTMLElement>('.side [aria-current]')!
here.parentElement!.scrollLeft = here.offsetLeft - 60
