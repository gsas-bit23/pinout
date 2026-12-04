// One read-only eval call, small enough for the landing page.
const PROCESSOR_39 = '0xCa6Fa40e0b548aBa9132F3f5050eE4C4c5eB7340'
const word = (x: number) => x.toString(16).padStart(64, '0')

/** Sends packed bytes (no 0x) to a circuit on processor 39 and returns the packed reply. */
export async function askCircuit(id: number, packed: string): Promise<string> {
  const data = `0x934d06ea${word(id)}${word(64)}${word(packed.length / 2)}${packed.padEnd(64, '0')}`
  const res = await fetch('https://rpc.xlayer.tech', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: PROCESSOR_39, data }, 'latest'] }),
  })
  const { result } = await res.json()
  if (!result) throw new Error('no result')
  const bytes = parseInt(result.slice(66, 130), 16)
  return result.slice(130, 130 + 2 * bytes)
}
