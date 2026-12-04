// The landing page adder: packs two numbers and asks the real circuit on X Layer (read-only eth_call).
const ADDER = '0xCa6Fa40e0b548aBa9132F3f5050eE4C4c5eB7340'
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const form = $('bench')
const word = (n: number) => n.toString(16).padStart(64, '0')
const le16 = (n: number) => [n & 255, n >> 8].map((b) => b.toString(16).padStart(2, '0')).join('')
let latest = 0
let timer = 0

async function ask(packed: string): Promise<string> {
  const data = `0x934d06ea${word(13)}${word(64)}${word(4)}${packed.padEnd(64, '0')}`
  const res = await fetch('https://rpc.xlayer.tech', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: ADDER, data }, 'latest'] }),
  })
  const { result } = await res.json()
  if (!result) throw new Error('no result')
  return result.slice(2 + 128, 2 + 128 + 6)
}

function update() {
  const values = ['a', 'b'].map((id) => $<HTMLInputElement>(id).value.trim())
  const valid = values.map((v) => /^\d+$/.test(v) && Number(v) <= 65535)
  ;['a', 'b'].forEach((id, i) => $(id).setAttribute('aria-invalid', String(!valid[i])))
  clearTimeout(timer)
  const turn = ++latest
  if (!valid.every(Boolean)) {
    form.classList.remove('busy')
    $('status').textContent = 'Each input is 16 bits wide: use 0 to 65535.'
    return
  }
  const [a, b] = values.map(Number) as [number, number]
  const packed = le16(a) + le16(b)
  $('bytes').textContent = packed
  $('va').textContent = String(a)
  $('vb').textContent = String(b)
  $('sum').textContent = '…'
  $('reply').textContent = '…'
  form.classList.add('busy')
  $('status').textContent = 'Asking the circuit on X Layer…'
  timer = window.setTimeout(async () => {
    try {
      const reply = await ask(packed)
      if (turn !== latest) return
      $('reply').textContent = reply
      $('sum').textContent = String(parseInt(reply.match(/../g)!.reverse().join(''), 16))
      $('status').textContent = 'Answered by the live circuit on X Layer.'
    } catch {
      if (turn !== latest) return
      $('status').textContent = 'X Layer did not answer. Change a number to try again.'
    }
    form.classList.remove('busy')
  }, 350)
}

form.addEventListener('input', update)
form.addEventListener('submit', (e) => {
  e.preventDefault()
  update()
})
