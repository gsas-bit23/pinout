# Pinout

**Call any TapeOut circuit on X Layer from Solidity, by name.**

![Pinout turns cpu.eval with packed hex bytes into one typed line of Solidity](public/og.png)

[Open the generator](https://pinout-one.vercel.app/app/) · [Docs](https://pinout-one.vercel.app/docs/)

TapeOut circuits take and return packed bytes. Put one pin in the wrong place and the call still succeeds, with the wrong answer. Builders have [reported exactly this](https://github.com/TapeOutProtocol/TAPs/issues/44).

Pinout reads a live circuit, lets you name its pins, and writes a typed Solidity library plus the Foundry tests that check it against mainnet.

```solidity
// by hand
bytes memory y = cpu.eval(13, hex"b0045901"); // hex"090600" ... which is?

// with Pinout
import {Adder16Pinout as Adder} from "./Adder16Pinout.sol";
uint24 sum = Adder.eval(Adder.Inputs({a: 1200, b: 345})).sum; // 1545
```

## Quick start

**In the browser:** open the [generator](https://pinout-one.vercel.app/app/), pick an example or enter a processor and circuit id, name the pins, download the files. No wallet needed.

**In a terminal** (Node 20+):

```sh
npx github:gsas-bit23/pinout inspect 39 13
npx github:gsas-bit23/pinout gen 39 13 --name Adder16 --out ./src/adder
npx github:gsas-bit23/pinout gas 39 13
```

`gen` writes four files: the library, its Foundry test, `pins.json` (your names, following the shape proposed in [TAPs #44](https://github.com/TapeOutProtocol/TAPs/issues/44)) and a README snippet. Reuse your names with `--profile pins.json`.

## Live and compiled mode

- **Live** (`eval`, `step`) calls the circuit on chain. This is the default.
- **Compiled** (`evalCompiled`, `stepCompiled`) is the same netlist as plain Solidity, for loops, hooks and `pure` functions. It does not call the circuit.

| Circuit | Gates | Live gas | Compiled gas | Less gas |
|---|---:|---:|---:|---:|
| Seven-segment decoder (39 #5) | 93 | 242,893 | 4,528 | 54× |
| 8 × 8-bit multiplier (39 #12) | 652 | 1,509,389 | 25,236 | 60× |
| 16-bit adder (39 #13) | 447 | 1,054,725 | 20,043 | 53× |
| Counter with memory (0 #4) | 10 | 95,243 | 480 | 198× |

Measured on X Layer state with `node scripts/measure-examples.mjs`. Every sampled answer matched. Gas is cheap on X Layer, so the point of compiled mode is fitting inside gas limits, not saving money.

## Tests

```sh
git clone --recursive https://github.com/gsas-bit23/pinout && cd pinout && npm install
npm test                                        # core, command guards, web app
forge test --fork-url https://rpc.xlayer.tech   # generated libraries against live circuits
```

- The evaluator passes every [official TAP-02 vector](test/fixtures/tap-02-vectors.json) and matches live `eval` and `step`.
- Each generated test compares three independent answers: the live circuit, the compiled code, and the TypeScript evaluator.
- Circuits with memory (LATCH) and circuits built from other circuits (REF) are covered.

## Example: a rate-limited vault

[`examples/rate-limiter`](examples/rate-limiter) is an original circuit of 24 NAND and 2 LATCH that allows 3 calls per window. [`RateLimitedVault.sol`](examples/rate-limiter/RateLimitedVault.sol) uses it to limit withdrawals, in both modes, with one shared counter. Its tests mint, tape out and use the circuit on a local fork.

The mainnet scripts **simulate by default** and print the cost, about 0.0027 OKB in total:

```sh
node scripts/tapeout-rate-limiter.mjs
node scripts/deploy-example.mjs
```

Sending real transactions needs all three of `--broadcast`, `CONFIRM_MAINNET=yes` and `PINOUT_WALLET` (a key file kept outside the repo). The scripts stop if a fee has risen or the gas price is above 0.05 gwei.

## Limits

- 256 inputs, 256 outputs and 256 state bits.
- Compiled mode stops at 1,000 gates. Live mode still works.
- Compiled mode copies a circuit's logic. If someone else designed it, check that you may reuse it.
- Generated code is not audited. Run its test before you deploy.

## Project layout

`src/core` library, `src/cli` command line, `web` site, `examples` generated output, `scripts` mainnet and maintenance scripts.

Built for X Layer TapeOut Accelerate. Unofficial community tool. [MIT](LICENSE) © Mateen Abbas. Fonts in `public/fonts` are under the SIL Open Font License.
