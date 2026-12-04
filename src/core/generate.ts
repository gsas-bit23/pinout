// Turns a circuit plus a pin profile into a Solidity library, its Foundry test and a README snippet.
import { getAddress } from 'viem/utils'
import { evaluate, type FlatCircuit } from './netlist.ts'
import { MAX_WORD, profileToJson, validateProfile, type Pin, type PinProfile } from './profile.ts'

export const MAX_COMPILED_GATES = 1000

export interface Generated {
  libraryName: string
  library: string
  test: string
  profile: string
  readme: string
  /** null when compiled mode is included, otherwise why it is not. */
  compiledUnavailable: string | null
}

const solType = (p: Pin) => (p.type === 'boolean' ? 'bool' : `uint${Math.ceil(p.bitWidth / 8) * 8}`)
const ones = (n: number) => (1n << BigInt(n)) - 1n
const hexWord = (v: bigint) => `0x${v.toString(16)}`
const maskOf = (pins: Pin[]) => pins.reduce((m, p) => m | (ones(p.bitWidth) << BigInt(p.bitOffset)), 0n)
const shl = (e: string, n: number) => (n ? `${e} << ${n}` : e)
const bitLabel = (p: Pin) => (p.bitWidth === 1 ? `bit ${p.bitOffset}` : `bits ${p.bitOffset}-${p.bitOffset + p.bitWidth - 1}`)

function structCode(struct: 'Inputs' | 'Outputs' | 'State', pins: Pin[]): string {
  if (!pins.length) return ''
  const pack = pins.map((p) => {
    if (p.type === 'boolean') return `        if (p.${p.name}) v |= ${hexWord(1n << BigInt(p.bitOffset))};`
    const guard = p.bitWidth % 8 ? `        if (p.${p.name} >> ${p.bitWidth} != 0) revert PinOverflow("${p.name}");\n` : ''
    return `${guard}        v |= ${shl(`uint256(p.${p.name})`, p.bitOffset)};`
  })
  const unpack = pins.map((p) =>
    p.type === 'boolean'
      ? `        p.${p.name} = v & ${hexWord(1n << BigInt(p.bitOffset))} != 0;`
      : `        p.${p.name} = ${solType(p)}(${p.bitWidth === 256 ? 'v' : `${p.bitOffset ? `(v >> ${p.bitOffset})` : 'v'} & ${hexWord(ones(p.bitWidth))}`});`,
  )
  return `
    struct ${struct} {
${pins.map((p) => `        ${solType(p)} ${p.name}; // ${bitLabel(p)}`).join('\n')}
    }

    function pack${struct}(${struct} memory p) internal pure returns (uint256 v) {
${pack.join('\n')}
    }

    function unpack${struct}(uint256 v) internal pure returns (${struct} memory p) {
${unpack.join('\n')}
    }
`
}

/** One memory word per signal, one line per gate, in netlist order. */
function logicCode(c: FlatCircuit): string {
  const at = (n: number) => (n ? `add(m, ${hexWord(BigInt(n * 32))})` : 'm')
  const get = (n: number) => `mload(${at(n)})`
  const lines = ['let m := mload(0x40)', `mstore(m, 0)`, `mstore(${at(1)}, 1)`]
  for (let i = 0; i < c.nIn; i++) lines.push(`mstore(${at(2 + i)}, and(${i ? `shr(${i}, x)` : 'x'}, 1))`)
  c.gates.forEach((g, k) => {
    const value =
      g.op === 'NAND'
        ? g.a === g.b
          ? `iszero(${get(g.a)})`
          : `iszero(and(${get(g.a)}, ${get(g.b)}))`
        : `and(${g.state ? `shr(${g.state}, state)` : 'state'}, 1)`
    lines.push(`mstore(${at(2 + c.nIn + k)}, ${value})`)
  })
  const gather = (v: string, nodes: number[]) =>
    nodes.forEach((n, i) => lines.push(`${v} := or(${v}, ${i ? `shl(${i}, ${get(n)})` : get(n)})`))
  gather('newState', c.latchD)
  gather('y', c.outputs)
  const params = c.nState ? 'uint256 state, uint256 x' : 'uint256 x'
  const returns = c.nState ? 'uint256 newState, uint256 y' : 'uint256 y'
  return `
    /// @dev The netlist, gate by gate. Signals live in scratch memory above the free pointer.
    function _logic(${c.nIn ? params : params.replace('uint256 x', 'uint256')}) private pure returns (${returns}) {
        assembly ("memory-safe") {
${lines.map((l) => `            ${l}`).join('\n')}
        }
    }
`
}

export function compiledProblem(c: FlatCircuit): string | null {
  return c.gates.length > MAX_COMPILED_GATES
    ? `Compiled mode is limited to ${MAX_COMPILED_GATES} gates and this circuit has ${c.gates.length}. Live mode still works.`
    : null
}

export function generate(c: FlatCircuit, profile: PinProfile, opts: { testImport?: string } = {}): Generated {
  for (const [label, n] of [['inputs', c.nIn], ['outputs', c.nOut], ['state bits', c.nState]] as const)
    if (n > MAX_WORD) throw new Error(`Pinout supports up to ${MAX_WORD} ${label}; this circuit has ${n}`)
  const issues = validateProfile(profile, c)
  if (issues.length) throw new Error(issues.map((i) => i.message).join('\n'))

  const lib = `${profile.name}Pinout`
  const iface = `I${profile.name}Circuit`
  const processor = getAddress(profile.circuit.processor)
  const id = BigInt(profile.circuit.circuitId)
  const live = id > 0n
  const stateful = c.nState > 0
  const compiledUnavailable = compiledProblem(c)
  const hasIn = profile.inputs.length > 0
  const verb = stateful ? 'step' : 'eval'

  const inParam = hasIn ? ['Inputs memory i'] : []
  const packed = hasIn ? 'packInputs(i)' : '0'
  const params = (...extra: string[]) => [...extra, ...(stateful ? ['uint256 state'] : []), ...inParam].join(', ')
  const ret = stateful ? 'uint256 newState, Outputs memory o' : 'Outputs memory o'
  const bytesLen = (n: number) => Math.ceil(n / 8)

  const library = `// SPDX-License-Identifier: MIT
// Generated by Pinout (https://github.com/gsas-bit23/pinout). Do not edit by hand.
// Circuit: ${live ? `X Layer (196), processor ${processor}, circuit #${id}` : 'not taped out yet'}
// ${c.nIn} inputs, ${c.nOut} outputs, ${c.nState} state bits, ${c.counts.nand} NAND, ${c.counts.latch} LATCH${c.counts.ref ? `, ${c.counts.ref} REF (expanded)` : ''}
pragma solidity ^0.8.20;

interface ${iface} {
${
  stateful
    ? `    function step(uint256 id, bytes calldata state, bytes calldata inputs)
        external
        view
        returns (bytes memory newState, bytes memory outputs);`
    : `    function eval(uint256 id, bytes calldata inputs) external view returns (bytes memory outputs);`
}
}

library ${lib} {
${
  live
    ? `    address internal constant PROCESSOR = ${processor};
    uint256 internal constant CIRCUIT_ID = ${id};

`
    : ''
}    error PinOverflow(string pin);
    error BadCircuitReply();
${structCode('Inputs', profile.inputs)}${structCode('Outputs', profile.outputs)}${structCode('State', profile.state)}${
    live
      ? `
    /// @notice Live mode: asks the circuit on chain.${stateful ? ' Start from state 0 and store newState.' : ''}
    function ${verb}(${params()}) internal view returns (${ret}) {
        return ${verb}At(${['PROCESSOR', 'CIRCUIT_ID', ...(stateful ? ['state'] : []), ...(hasIn ? ['i'] : [])].join(', ')});
    }
`
      : ''
  }
    /// @notice Live mode against any copy of this circuit.
    function ${verb}At(${params('address processor', 'uint256 circuitId')}) internal view returns (${ret}) {
${
  stateful
    ? `        (bytes memory s, bytes memory y) =
            ${iface}(processor).step(circuitId, _toBytes(state, ${bytesLen(c.nState)}), _toBytes(${packed}, ${bytesLen(c.nIn)}));
        newState = _fromBytes(s, ${bytesLen(c.nState)});
        o = unpackOutputs(_fromBytes(y, ${bytesLen(c.nOut)}));`
    : `        bytes memory y = ${iface}(processor).eval(circuitId, _toBytes(${packed}, ${bytesLen(c.nIn)}));
        o = unpackOutputs(_fromBytes(y, ${bytesLen(c.nOut)}));`
}
    }
${
  compiledUnavailable
    ? `
    // ${compiledUnavailable}
`
    : `
    /// @notice Compiled mode: the same logic as plain code. Does not call the circuit.
    function ${verb}Compiled(${params()}) internal pure returns (${ret}) {
${
  stateful
    ? `        uint256 y;
        (newState, y) = _logic(state, ${packed});
        o = unpackOutputs(y);`
    : `        o = unpackOutputs(_logic(${packed}));`
}
    }
`
}
    /// @dev TAP-02 packing: bit i is bit (i % 8) of byte (i / 8).
    function _toBytes(uint256 v, uint256 n) private pure returns (bytes memory b) {
        b = new bytes(n);
        for (uint256 k; k < n; ++k) b[k] = bytes1(uint8(v >> (8 * k)));
    }

    function _fromBytes(bytes memory b, uint256 n) private pure returns (uint256 v) {
        if (b.length != n) revert BadCircuitReply();
        for (uint256 k; k < n; ++k) v |= uint256(uint8(b[k])) << (8 * k);
    }
${compiledUnavailable ? '' : logicCode(c)}}
`

  return {
    libraryName: lib,
    library,
    test: testCode(c, profile, lib, opts.testImport ?? `./${lib}.sol`, !compiledUnavailable),
    profile: profileToJson(profile),
    readme: readmeCode(c, profile, lib, !compiledUnavailable),
    compiledUnavailable,
  }
}

/** Deterministic edge cases and random vectors, answered by the TypeScript evaluator. */
export function vectors(c: FlatCircuit, inputMask: bigint, count = 24) {
  let seed = 0x9e3779b9
  const rnd = (bits: number) => {
    let v = 0n
    for (let i = 0; i < bits; i += 16) {
      seed = (Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) | 0
      v |= BigInt((seed >>> 8) & 0xffff) << BigInt(i)
    }
    return v & ones(bits)
  }
  const pairs: [bigint, bigint][] = [[0n, 0n], [ones(c.nState), ones(c.nIn)]]
  for (let i = 0; i < Math.min(c.nIn, 8); i++) pairs.push([0n, 1n << BigInt(i)])
  while (pairs.length < count) pairs.push([rnd(c.nState), rnd(c.nIn)])
  const seen = new Set<string>()
  return pairs.flatMap(([state, raw]) => {
    const inputs = raw & inputMask
    const key = `${state}/${inputs}`
    if (seen.has(key)) return []
    seen.add(key)
    const r = evaluate(c, inputs, state)
    return [{ state, inputs, newState: r.state, outputs: r.outputs }]
  })
}

function testCode(c: FlatCircuit, profile: PinProfile, lib: string, importPath: string, compiled: boolean): string {
  const stateful = c.nState > 0
  const live = BigInt(profile.circuit.circuitId) > 0n
  const hasIn = profile.inputs.length > 0
  const inMask = maskOf(profile.inputs)
  const outMask = maskOf(profile.outputs)
  const verb = stateful ? 'step' : 'eval'
  const args = [...(stateful ? ['state'] : []), ...(hasIn ? [`${lib}.unpackInputs(x)`] : [])].join(', ')
  const narrow = profile.inputs.find((p) => p.type === 'uint' && p.bitWidth % 8)

  const fnParams = [...(stateful ? ['uint256 state'] : []), ...(hasIn ? ['uint256 x'] : [])].join(', ')
  const run = (kind: 'live' | 'compiled') => `
    function _${kind}(${fnParams}) internal ${kind === 'live' ? 'view' : 'pure'} returns (${stateful ? 'uint256 s, uint256 y' : 'uint256 y'}) {
        ${stateful ? `${lib}.Outputs memory o;
        (s, o)` : `${lib}.Outputs memory o`} = ${lib}.${verb}${kind === 'live' ? '' : 'Compiled'}(${args});
        y = ${lib}.packOutputs(o);
    }
`
  const roundTrip = (name: string, mask: bigint) => `
    function testFuzz_${name}RoundTrip(uint256 raw) public pure {
        raw &= ${hexWord(mask)};
        assertEq(${lib}.pack${name}(${lib}.unpack${name}(raw)), raw);
    }
`
  const modes = [...(live ? ['live'] : []), ...(compiled ? ['compiled'] : [])]
  const vec = vectors(c, inMask)
  return `// SPDX-License-Identifier: MIT
// Generated by Pinout. Run: forge test --fork-url https://rpc.xlayer.tech
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {${lib}} from "${importPath}";

contract ${lib}Test is Test {
    struct Vector {${stateful ? '\n        uint256 state;' : ''}
        uint256 inputs;${stateful ? '\n        uint256 newState;' : ''}
        uint256 outputs;
    }
${
  live
    ? `
    modifier onlyFork() {
        vm.skip(${lib}.PROCESSOR.code.length == 0); // live checks need --fork-url
        _;
    }
`
    : ''
}${modes.map((m) => run(m as 'live' | 'compiled')).join('')}
    /// Expected values come from Pinout's own TAP-02 evaluator, not from the code under test.
    function _vectors() internal pure returns (Vector[] memory v) {
        v = new Vector[](${vec.length});
${vec.map((v, i) => `        v[${i}] = Vector(${(stateful ? [v.state, v.inputs, v.newState, v.outputs & outMask] : [v.inputs, v.outputs & outMask]).map(hexWord).join(', ')});`).join('\n')}
    }
${modes
  .map(
    (m) => `
    function test_${m}MatchesExpected() public ${m === 'live' ? 'onlyFork' : 'pure'} {
        Vector[] memory v = _vectors();
        for (uint256 k; k < v.length; ++k) {
${
  stateful
    ? `            (uint256 s, uint256 y) = _${m}(${['v[k].state', ...(hasIn ? ['v[k].inputs'] : [])].join(', ')});
            assertEq(y, v[k].outputs, "outputs");
            assertEq(s, v[k].newState, "state");`
    : `            assertEq(_${m}(${hasIn ? 'v[k].inputs' : ''}), v[k].outputs, "outputs");`
}
        }
    }
`,
  )
  .join('')}${
    live && compiled
      ? `
    /// ${stateful ? 'Runs both modes side by side for 32 beats from power-on state.' : 'Random inputs through both modes.'}
    function test_compiledMatchesLive() public onlyFork {
${stateful ? '        uint256 state;\n' : ''}        for (uint256 k; k < 32; ++k) {
${hasIn ? `            uint256 x = uint256(keccak256(abi.encode(k))) & ${hexWord(inMask)};\n` : ''}${
  stateful
    ? `            (uint256 s1, uint256 y1) = _live(state${hasIn ? ', x' : ''});
            (uint256 s2, uint256 y2) = _compiled(state${hasIn ? ', x' : ''});
            assertEq(y1, y2, "outputs");
            assertEq(s1, s2, "state");
            state = s1;`
    : `            assertEq(_live(${hasIn ? 'x' : ''}), _compiled(${hasIn ? 'x' : ''}), "outputs");`
}
        }
    }
`
      : ''
  }${hasIn ? roundTrip('Inputs', inMask) : ''}${roundTrip('Outputs', outMask)}${profile.state.length ? roundTrip('State', maskOf(profile.state)) : ''}${
    narrow
      ? `
    function packExternal(${lib}.Inputs memory i) external pure returns (uint256) {
        return ${lib}.packInputs(i);
    }

    function test_rejectsValueTooBigForPin() public {
        ${lib}.Inputs memory i;
        i.${narrow.name} = type(${solType(narrow)}).max;
        vm.expectRevert(abi.encodeWithSelector(${lib}.PinOverflow.selector, "${narrow.name}"));
        this.packExternal(i);
    }
`
      : ''
  }}
`
}

/** A call a reader can paste, e.g. `AdderPinout.eval(AdderPinout.Inputs({a: 3, b: 5}))`. */
export function callExample(c: Pick<FlatCircuit, 'nState'>, profile: PinProfile, mode: 'live' | 'compiled' = 'live'): string {
  const lib = `${profile.name}Pinout`
  const value = (p: Pin) => (p.type === 'boolean' ? 'true' : '1')
  const inputs = profile.inputs.length ? `${lib}.Inputs({${profile.inputs.map((p) => `${p.name}: ${value(p)}`).join(', ')}})` : ''
  const notTapedOut = BigInt(profile.circuit.circuitId) === 0n
  const suffix = mode === 'compiled' ? 'Compiled' : notTapedOut ? 'At' : ''
  const where = mode === 'live' && notTapedOut ? ['processor', 'circuitId'] : []
  return c.nState
    ? `(uint256 newState, ${lib}.Outputs memory o) = ${lib}.step${suffix}(${[...where, 'state', inputs].filter(Boolean).join(', ')});`
    : `${lib}.Outputs memory o = ${lib}.eval${suffix}(${[...where, inputs].filter(Boolean).join(', ')});`
}

function readmeCode(c: FlatCircuit, profile: PinProfile, lib: string, compiled: boolean): string {
  return `## ${lib}

Typed Solidity access to a TapeOut circuit on X Layer, generated by [Pinout](https://github.com/gsas-bit23/pinout).

\`\`\`solidity
import {${lib}} from "./${lib}.sol";

// Live mode: asks the circuit on chain
${callExample(c, profile)}
${compiled ? `\n// Compiled mode: same logic, no external call\n${callExample(c, profile, 'compiled')}\n` : ''}\`\`\`

Check it: \`forge test --fork-url https://rpc.xlayer.tech\`
`
}
