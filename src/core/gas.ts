// Measures live against compiled gas in a single eth_call. The harness exists only inside that call.
import { encodeFunctionData, decodeFunctionResult, parseAbi, type Client } from 'viem'
import { call } from 'viem/actions'
import type { FlatCircuit, Hex } from './netlist.ts'
import type { PinProfile } from './profile.ts'
import { generate } from './generate.ts'

export interface GasReport {
  liveGas: number
  compiledGas: number | null
  /** How many sampled inputs gave the same answer in both modes. */
  matches: number
  samples: number
}

export interface SolcInput {
  source: string
  contract: string
}

const HARNESS: Hex = '0x00000000000000000000000000000000009100A7'
const harnessAbi = parseAbi(['function run(uint256 samples) view returns (uint256 liveGas, uint256 compiledGas, uint256 matches)'])

export function harnessSource(c: FlatCircuit, profile: PinProfile): SolcInput {
  const g = generate(c, profile)
  const lib = g.libraryName
  const verb = c.nState ? 'step' : 'eval'
  const args = [...(c.nState ? ['state'] : []), ...(profile.inputs.length ? ['i'] : [])].join(', ')
  const lhs = (s: string, o: string) => (c.nState ? `(${s}, ${o})` : o)
  const compiled = !g.compiledUnavailable
  return {
    contract: 'GasHarness',
    source: `${g.library}
contract GasHarness {
    function run(uint256 samples) external view returns (uint256 liveGas, uint256 compiledGas, uint256 matches) {
        uint256 state;
        for (uint256 k; k < samples; ++k) {
            ${profile.inputs.length ? `${lib}.Inputs memory i = ${lib}.unpackInputs(uint256(keccak256(abi.encode(k))));` : ''}
            ${lib}.Outputs memory a;
            ${lib}.Outputs memory b;
            uint256 sa;
            uint256 sb;
            uint256 g = gasleft();
            ${lhs('sa', 'a')} = ${lib}.${verb}(${args});
            if (k == 0) liveGas = g - gasleft();
            ${
              compiled
                ? `g = gasleft();
            ${lhs('sb', 'b')} = ${lib}.${verb}Compiled(${args});
            if (k == 0) compiledGas = g - gasleft();
            if (sa == sb && ${lib}.packOutputs(a) == ${lib}.packOutputs(b)) ++matches;`
                : ''
            }
            state = sa;
        }
    }
}
`,
  }
}

export const solcJson = ({ source }: SolcInput) =>
  JSON.stringify({
    language: 'Solidity',
    sources: { 'Harness.sol': { content: source } },
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'shanghai',
      outputSelection: { '*': { '*': ['evm.deployedBytecode.object'] } },
    },
  })

export function solcBytecode(output: string, contract: string): Hex {
  const o = JSON.parse(output)
  const error = (o.errors ?? []).find((e: any) => e.severity === 'error')
  if (error) throw new Error(`Solidity compiler: ${error.formattedMessage}`)
  return `0x${o.contracts['Harness.sol'][contract].evm.deployedBytecode.object}`
}

export async function measureGas(client: Client, c: { gates: { length: number } }, harness: Hex): Promise<GasReport> {
  const compiled = c.gates.length <= 1000
  // A live call costs roughly 2,400 gas per gate; stay inside the node's eth_call gas cap.
  const samples = compiled ? Math.max(1, Math.min(16, Math.floor(35_000_000 / (c.gates.length * 2600 + 60_000)))) : 1
  const { data } = await call(client, {
    to: HARNESS,
    data: encodeFunctionData({ abi: harnessAbi, functionName: 'run', args: [BigInt(samples)] }),
    gas: compiled ? 45_000_000n : 200_000_000n,
    stateOverride: [{ address: HARNESS, code: harness }],
  })
  if (!data) throw new Error('The gas measurement returned nothing')
  const [live, comp, matches] = decodeFunctionResult({ abi: harnessAbi, functionName: 'run', data })
  return { liveGas: Number(live), compiledGas: compiled ? Number(comp) : null, matches: Number(matches), samples }
}
