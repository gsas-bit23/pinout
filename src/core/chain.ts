// Read-only access to TapeOut on X Layer mainnet.
import { createClient, fallback, getAddress, http, isAddress, parseAbi, zeroAddress, type Address, type Client } from 'viem'
import { readContract } from 'viem/actions'
import { decodeNetlist, flatten, refKey, refsOf, MAX_FLAT_GATES, MAX_REF_DEPTH, NetlistError, type Circuit, type FlatCircuit, type Hex, type RefMap } from './netlist.ts'

export const CHAIN_ID = 196
export const RPC_URL = 'https://rpc.xlayer.tech'
export const FACTORY: Address = '0x1f09DAeFA827f02CBb40967cc91b259763760761'
export const FAST_LOAD_DEADLINE_MS = 13_000

export const circuitsAbi = parseAbi([
  'function circuitInfo(uint256 id) view returns (uint32 nIn, uint32 nOut, uint32 nState, uint32 gateCount)',
  'function netlist(uint256 id) view returns (bytes)',
  'function eval(uint256 id, bytes inputs) view returns (bytes)',
  'function step(uint256 id, bytes state, bytes inputs) view returns (bytes newState, bytes outputs)',
  'function ownerOf(uint256 tokenId) view returns (address)',
])
const factoryAbi = parseAbi(['function cpus(uint256) view returns (address)', 'function cpuCount() view returns (uint256)'])

export const NO_ANSWER = 'X Layer RPC did not answer. Wait a few seconds and try again'

export function makeClient(rpc?: string): Client {
  // The public node allows about 7 requests a second, so retry patiently before falling back.
  const opts = { timeout: 30_000, retryCount: 5, retryDelay: 400 }
  return createClient({
    transport: rpc ? http(rpc, opts) : fallback([http(RPC_URL, opts), http('https://xlayerrpc.okx.com', opts)]),
  })
}

/** Short-timeout client for interactive viewer/check pages so unreachable RPCs fail fast. */
export function makeFastClient(rpc?: string): Client {
  const opts = { timeout: 6_000, retryCount: 1, retryDelay: 250 }
  return createClient({
    transport: rpc ? http(rpc, opts) : fallback([http(RPC_URL, opts), http('https://xlayerrpc.okx.com', opts)]),
  })
}

/** Rejects with a clean RPC error if `promise` does not settle within `ms` milliseconds. */
export function withDeadline<T>(promise: Promise<T>, ms: number, errorMessage = NO_ANSWER): Promise<T> {
  if (ms <= 0 || !Number.isFinite(ms)) return promise
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(errorMessage)), ms)
    promise.then(
      (v) => {
        clearTimeout(timer)
        resolve(v)
      },
      (e) => {
        clearTimeout(timer)
        reject(e)
      },
    )
  })
}

export interface DirectRefInfo {
  processor: Address
  circuitId: bigint
  nIn: number
  nOut: number
  nState: number
  gateCount: number
  nand: number
  latch: number
  ref: number
}

export interface LiveCircuit {
  processor: Address
  circuitId: bigint
  netlist: Hex
  circuit: Circuit
  flat: FlatCircuit
  directRefs?: DirectRefInfo[]
}

/** Accepts a processor index ("12") or its circuits contract address. */
export async function resolveProcessor(client: Client, processor: string, blockNumber?: bigint): Promise<Address> {
  const p = processor.trim()
  if (isAddress(p, { strict: false })) return getAddress(p)
  if (!/^\d{1,9}$/.test(p)) throw new Error('Enter a processor number (like 12) or its 0x circuits address')
  const index = BigInt(p)
  const blockOpt = blockNumber !== undefined ? { blockNumber } : {}
  const cpu = await readContract(client, { address: FACTORY, abi: factoryAbi, functionName: 'cpus', args: [index], ...blockOpt }).catch((e) => {
    if (/revert/i.test(String(e))) return zeroAddress
    throw new Error(NO_ANSWER, { cause: e })
  })
  if (cpu !== zeroAddress) return cpu
  const count = await readContract(client, { address: FACTORY, abi: factoryAbi, functionName: 'cpuCount', ...blockOpt })
  throw new Error(`Processor ${p} does not exist. X Layer has processors 0 to ${count - 1n}`)
}

async function readCircuit(client: Client, address: Address, id: bigint, blockNumber?: bigint) {
  const blockOpt = blockNumber !== undefined ? { blockNumber } : {}
  const read = { address, abi: circuitsAbi, args: [id], ...blockOpt } as const
  const [[nIn, nOut, nState, gateCount], netlist] = await Promise.all([
    readContract(client, { ...read, functionName: 'circuitInfo' }),
    readContract(client, { ...read, functionName: 'netlist' }),
  ]).catch((e) => {
    if (/no circuit|returned no data|revert/i.test(String(e))) throw new Error(`Circuit #${id} was not found on processor ${address}`)
    throw new Error(NO_ANSWER, { cause: e })
  })
  if (gateCount > MAX_FLAT_GATES)
    throw new NetlistError(`Circuit has ${gateCount.toLocaleString('en')} gates; Pinout reads up to ${MAX_FLAT_GATES.toLocaleString('en')}`)
  return { nState, gateCount, netlist, circuit: decodeNetlist(netlist, nIn, nOut) }
}

export async function loadCircuit(client: Client, processor: string, circuitId: string | bigint, blockNumber?: bigint): Promise<LiveCircuit> {
  if (typeof circuitId === 'string' && !/^\d{1,20}$/.test(circuitId.trim())) throw new Error('Circuit id must be a whole number')
  const id = BigInt(circuitId)
  const address = await resolveProcessor(client, processor, blockNumber)
  const top = await readCircuit(client, address, id, blockNumber)

  const refs: RefMap = new Map()
  const direct = refsOf(top.circuit)
  let frontier = direct
  for (let depth = 0; frontier.length; depth++) {
    if (depth >= MAX_REF_DEPTH) throw new NetlistError(`REF nesting deeper than ${MAX_REF_DEPTH}`)
    const next: typeof frontier = []
    for (const r of frontier) {
      const key = refKey(r.cpu, r.id)
      if (refs.has(key)) continue
      const sub = await readCircuit(client, getAddress(r.cpu), r.id, blockNumber)
      refs.set(key, sub.circuit)
      next.push(...refsOf(sub.circuit))
    }
    frontier = next
  }

  const flat = flatten(top.circuit, refs)
  if (flat.nState !== top.nState || flat.counts.nand + flat.counts.latch !== top.gateCount)
    throw new NetlistError('Decoded netlist disagrees with circuitInfo')

  const directRefs: DirectRefInfo[] = direct.map((r) => {
    const sub = refs.get(refKey(r.cpu, r.id))!
    const subFlat = flatten(sub, refs)
    return {
      processor: getAddress(r.cpu),
      circuitId: r.id,
      nIn: subFlat.nIn,
      nOut: subFlat.nOut,
      nState: subFlat.nState,
      gateCount: subFlat.counts.nand + subFlat.counts.latch,
      nand: subFlat.counts.nand,
      latch: subFlat.counts.latch,
      ref: subFlat.counts.ref,
    }
  })

  return { processor: address, circuitId: id, netlist: top.netlist, circuit: top.circuit, flat, directRefs }
}

/** Read-only eth_call of ownerOf(circuitId) (ERC-721). Returns null if unavailable or reverted. */
export async function ownerOfCircuit(client: Client, processor: Address, circuitId: bigint): Promise<Address | null> {
  try {
    const owner = await readContract(client, { address: processor, abi: circuitsAbi, functionName: 'ownerOf', args: [circuitId] })
    return owner === zeroAddress ? null : getAddress(owner)
  } catch {
    return null
  }
}

/** Read-only eth_call of eval(circuitId, packedInputs) on the processor contract. */
export async function evalOnChain(client: Client, processor: Address, circuitId: bigint, inputsHex: Hex): Promise<Hex> {
  try {
    return await readContract(client, { address: processor, abi: circuitsAbi, functionName: 'eval', args: [circuitId, inputsHex] })
  } catch (e) {
    if (/no circuit|returned no data|revert/i.test(String(e))) throw new Error(`Circuit #${circuitId} could not be evaluated on chain`)
    throw new Error(NO_ANSWER, { cause: e })
  }
}

/** Read-only eth_call of step(circuitId, packedState, packedInputs) on the processor contract. */
export async function stepOnChain(
  client: Client,
  processor: Address,
  circuitId: bigint,
  stateHex: Hex,
  inputsHex: Hex,
): Promise<{ newState: Hex; outputs: Hex }> {
  try {
    const [newState, outputs] = await readContract(client, {
      address: processor,
      abi: circuitsAbi,
      functionName: 'step',
      args: [circuitId, stateHex, inputsHex],
    })
    return { newState, outputs }
  } catch (e) {
    if (/no circuit|returned no data|revert/i.test(String(e))) throw new Error(`Circuit #${circuitId} could not be evaluated on chain`)
    throw new Error(NO_ANSWER, { cause: e })
  }
}
