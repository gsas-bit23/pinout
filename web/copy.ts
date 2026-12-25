import { getLang } from './i18n.ts'

export async function copyText(button: HTMLElement, text: string) {
  const was = button.innerHTML
  const zh = getLang() === 'zh'
  let said = zh ? '已复制' : 'Copied'
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    said = zh ? '已拦截' : 'Blocked'
  }
  button.textContent = said
  setTimeout(() => {
    if (button.dataset.en !== undefined && button.dataset.zh !== undefined) {
      button.textContent = getLang() === 'zh' ? button.dataset.zh : button.dataset.en
    } else {
      button.innerHTML = was
    }
  }, 1800)
}
