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
