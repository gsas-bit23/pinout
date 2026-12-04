// Shared guards for the two mainnet scripts. Both simulate unless told otherwise, twice.
import { existsSync, readFileSync } from 'node:fs'
import solc from 'solc'
import { createPublicClient, createWalletClient, defineChain, encodeDeployData, formatEther, http, parseAbi, parseGwei, parseEther } from 'viem'

export const ROOT = new URL('../', import.meta.url)
export const RECORD = new URL('deployments/xlayer.json', ROOT)
export const PROCESSOR = '0x60918C204F3c94630D3D793738Fc36293c8405D6' // processor 222
export const TRANSISTORS = '0x0F7E9ed401Fe35010eBC4d021a204bA031A23194'
export const WINDOW_SECONDS = 3600n
export const NAND = 0n
export const LATCH = 1n
export const COUNTS = { [NAND]: 24n, [LATCH]: 2n }

/** Fees seen on 2026-12-04. The scripts stop if a live fee is higher. */
const EXPECTED = { mintPrice: 1_000_000_000_000n, protocolFee: 660_000_000_000_000n, tapeoutFee: 1_300_000_000_000_000n }
const MAX_GAS_PRICE = parseGwei('0.05')

export const chain = defineChain({
  id: 196,
  name: 'X Layer',
  nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 },
  rpcUrls: { default: { http: ['https://rpc.xlayer.tech'] } },
})
export const client = createPublicClient({ chain, transport: http(undefined, { retryCount: 6, retryDelay: 500, timeout: 60_000 }) })

export const transistorsAbi = parseAbi([
  'function mintPrice() view returns (uint256)',
  'function protocolFee() view returns (uint256)',
  'function balanceOf(address, uint256) view returns (uint256)',
  'function mint(uint256 id, uint256 amount) payable',
])
export const circuitsAbi = parseAbi([
  'function TAPEOUT_FEE() view returns (uint256)',
  'function tapeout(bytes netlist, uint32 nIn, uint32 nOut) payable returns (uint256)',
  'event TapedOut(uint256 indexed id, address indexed owner, uint32 gateCount, uint32 nState)',
])

export const circuit = JSON.parse(readFileSync(new URL('examples/rate-limiter/netlist.json', ROOT), 'utf8'))
export const record = () => (existsSync(RECORD) ? JSON.parse(readFileSync(RECORD, 'utf8')) : {})

export function broadcasting() {
  const flag = process.argv.includes('--broadcast')
  const env = process.env.CONFIRM_MAINNET === 'yes'
  if (flag !== env) throw new Error('To send real transactions, use --broadcast AND set CONFIRM_MAINNET=yes. Nothing was sent.')
  return flag && env
}

/** PINOUT_WALLET points at a file outside the repo. A dry run reads only the address from it. */
export function walletAddress() {
  const path = process.env.PINOUT_WALLET
  return (path && readFileSync(path, 'utf8').match(/^ADDRESS=(0x[0-9a-fA-F]{40})$/m)?.[1]) || '0x00000000000000000000000000000000DeaDBeef'
}

export async function walletClient() {
  const { privateKeyToAccount } = await import('viem/accounts')
  if (!process.env.PINOUT_WALLET) throw new Error('Set PINOUT_WALLET to the wallet file')
  const key = readFileSync(process.env.PINOUT_WALLET, 'utf8').match(/^PRIVATE_KEY=(0x[0-9a-fA-F]{64})$/m)?.[1]
  if (!key) throw new Error('The wallet file has no valid key line')
  return createWalletClient({ chain, transport: http(), account: privateKeyToAccount(key) })
}

export async function checkCosts() {
  const [chainId, gasPrice, mintPrice, protocolFee, tapeoutFee] = [
    await client.getChainId(),
    await client.getGasPrice(),
    await client.readContract({ address: TRANSISTORS, abi: transistorsAbi, functionName: 'mintPrice' }),
    await client.readContract({ address: TRANSISTORS, abi: transistorsAbi, functionName: 'protocolFee' }),
    await client.readContract({ address: PROCESSOR, abi: circuitsAbi, functionName: 'TAPEOUT_FEE' }),
  ]
  if (chainId !== 196) throw new Error(`Wrong chain: ${chainId}`)
  const fees = { mintPrice, protocolFee, tapeoutFee }
  for (const k in EXPECTED) if (fees[k] > EXPECTED[k]) throw new Error(`${k} rose to ${formatEther(fees[k])} OKB (expected ${formatEther(EXPECTED[k])}). Stopping.`)
  if (gasPrice > MAX_GAS_PRICE) throw new Error(`Gas price is ${gasPrice} wei, above 0.05 gwei. Others have overpaid at 1.52 gwei. Stopping.`)
  // Explicit, so no wallet default can overpay.
  const gas = { maxFeePerGas: gasPrice * 2n < MAX_GAS_PRICE ? gasPrice * 2n : MAX_GAS_PRICE, maxPriorityFeePerGas: 1n }
  return { ...fees, gasPrice, gas }
}

function compile(sources, file, contract) {
  const input = {
    language: 'Solidity',
    sources: Object.fromEntries(Object.entries(sources).map(([k, content]) => [k, { content }])),
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'shanghai', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } } },
  }
  const out = JSON.parse(solc.compile(JSON.stringify(input)))
  const error = out.errors?.find((e) => e.severity === 'error')
  if (error) throw new Error(error.formattedMessage)
  const c = out.contracts[file][contract]
  return { abi: c.abi, bytecode: `0x${c.evm.bytecode.object}`, runtime: `0x${c.evm.deployedBytecode.object}` }
}

export function compileVault() {
  const read = (f) => readFileSync(new URL(`examples/rate-limiter/${f}`, ROOT), 'utf8')
  return compile({ 'RateLimitedVault.sol': read('RateLimitedVault.sol'), 'RateLimiterPinout.sol': read('RateLimiterPinout.sol') }, 'RateLimitedVault.sol', 'RateLimitedVault')
}

const SIMULATOR = `pragma solidity ^0.8.20;
contract Simulator {
    struct Call { address to; uint256 value; bytes data; }
    struct Result { bool ok; uint256 gas; bytes ret; }
    receive() external payable {}
    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external pure returns (bytes4) { return 0xf23a6e61; }
    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) { return 0x150b7a02; }
    /// Runs the calls in order, then creates the vault for the circuit the last call returned.
    function run(Call[] calldata c, bytes calldata creation, uint256 window) external returns (Result[] memory r, address vault, uint256 vaultGas) {
        r = new Result[](c.length);
        uint256 g;
        for (uint256 i; i < c.length; ++i) {
            g = gasleft();
            (bool ok, bytes memory ret) = c[i].to.call{value: c[i].value}(c[i].data);
            r[i] = Result(ok, g - gasleft(), ret);
            require(ok, "simulated call failed");
        }
        bytes memory code = abi.encodePacked(creation, abi.encode(${PROCESSOR}, abi.decode(r[c.length - 1].ret, (uint256)), window));
        g = gasleft();
        assembly { vault := create(0, add(code, 32), mload(code)) }
        vaultGas = g - gasleft();
        require(vault != address(0), "vault creation failed");
    }
}`

/** The whole plan inside one eth_call, with a pretend balance. Nothing is sent. */
export async function simulate(from, calls) {
  const sim = compile({ 'S.sol': SIMULATOR }, 'S.sol', 'Simulator')
  const { result } = await client.simulateContract({
    address: from, account: from, abi: sim.abi, functionName: 'run',
    args: [calls, compileVault().bytecode, WINDOW_SECONDS],
    gas: 45_000_000n,
    stateOverride: [{ address: from, balance: parseEther('1'), code: sim.runtime }],
  })
  return result
}

/** Transaction overhead: 21,000 plus calldata, and 32,000 plus init code words when creating. */
export function intrinsicGas(data, create = false) {
  const bytes = data.slice(2).match(/../g) ?? []
  const zero = bytes.filter((b) => b === '00').length
  return 21_000n + BigInt(zero * 4 + (bytes.length - zero) * 16) + (create ? BigInt(2 * Math.ceil(bytes.length / 32)) : 0n)
}

export const vaultData = (vault, id) => encodeDeployData({ ...vault, args: [PROCESSOR, id, WINDOW_SECONDS] })
export const okb = (wei) => `${Number(formatEther(wei)).toFixed(6)} OKB`
export async function waitOk(hash) {
  console.log('  sent', hash)
  const r = await client.waitForTransactionReceipt({ hash })
  if (r.status !== 'success') throw new Error(`Transaction reverted: ${hash}`)
  return r
}
