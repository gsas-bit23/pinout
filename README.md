# Pinout

**Call any TapeOut circuit on X Layer from Solidity, by name.**

![The Pinout landing page: call any TapeOut circuit from Solidity, by name](public/og.png)

[Open the generator](https://pinout-one.vercel.app/app/) · [Docs](https://pinout-one.vercel.app/docs/)

Follow Pinout on X: [@p_inout](https://x.com/p_inout)

TapeOut circuits take and return packed bytes. Put one pin in the wrong place and the call still succeeds, with the wrong answer. Builders have [reported exactly this](https://github.com/TapeOutProtocol/TAPs/issues/44).

Pinout reads a live circuit, lets you name its pins, and writes a typed Solidity library plus the Foundry tests that check it against mainnet.

```solidity
// by hand
bytes memory y = cpu.eval(13, hex"b0045901"); // hex"090600" ... which is?

// with Pinout
import {Adder16Pinout as Adder} from "./Adder16Pinout.sol";
uint24 sum = Adder.eval(Adder.Inputs({a: 1200, b: 345})).sum; // 1545
```

## Live on X Layer mainnet

We taped out our own circuit with this repo: a rate limiter that allows 3 calls per window, and a vault that uses it.
[Load it in the generator](https://pinout-one.vercel.app/app/?p=222&c=1023).

| What | Where |
|---|---|
| Circuit | **#1023** on processor 222, 24 NAND + 2 LATCH |
| Processor | [`0x60918C204F3c94630D3D793738Fc36293c8405D6`](https://www.oklink.com/xlayer/address/0x60918C204F3c94630D3D793738Fc36293c8405D6) |
| Vault | [`0xf6e38ad3f6960090f81ec0da9873b90fa71be4c7`](https://www.oklink.com/xlayer/address/0xf6e38ad3f6960090f81ec0da9873b90fa71be4c7) |
| Vault source | Verified: [Sourcify full match](https://repo.sourcify.dev/196/0xF6E38Ad3f6960090F81ec0DA9873B90FA71Be4c7/) (solc 0.8.28, optimizer 200 runs, shanghai; constructor args: processor 222, circuit 1023, window 3600 s). Also submitted to OKLink |
| Mint 24 NAND | [`0xdfff9404ce5931b884208c72ce5fa2568aa00452a42ddb6332775c55f9599aa9`](https://www.oklink.com/xlayer/tx/0xdfff9404ce5931b884208c72ce5fa2568aa00452a42ddb6332775c55f9599aa9) |
| Mint 2 LATCH | [`0xab0e4699baf736387c2e0ddb1d31adbeed863442ab1b72d1215c1a2db234d2ba`](https://www.oklink.com/xlayer/tx/0xab0e4699baf736387c2e0ddb1d31adbeed863442ab1b72d1215c1a2db234d2ba) |
| Tape-out | [`0xae8543cf47b7137020cc258e7db45d5cf192f180b289e4bef3f4d6fcf4002cb5`](https://www.oklink.com/xlayer/tx/0xae8543cf47b7137020cc258e7db45d5cf192f180b289e4bef3f4d6fcf4002cb5) |
| Vault deployment | [`0xb47ba15e78fda7da6894e786d0adf1fcb1c030eb929bebfae90a0426662cc8cd`](https://www.oklink.com/xlayer/tx/0xb47ba15e78fda7da6894e786d0adf1fcb1c030eb929bebfae90a0426662cc8cd) |
| Total cost | 0.002695 OKB, including fees and gas |

Check it yourself. Nothing here needs a wallet:

```sh
npx github:gsas-bit23/pinout inspect 222 1023
# in a clone of this repo: the generated library and the deployed vault, on a mainnet fork
forge test --match-path "examples/rate-limiter-live/*" --fork-url https://rpc.xlayer.tech
```

The [generated library and its tests](examples/rate-limiter-live) came from `pinout gen 222 1023`. `npm test` also checks that the vault's on-chain bytecode matches [its source](examples/rate-limiter/RateLimitedVault.sol).
To tape out your own copy, see [the scripts below](#example-a-rate-limited-vault).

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
| Rate limiter (222 #1023) | 26 | 92,404 | 1,304 | 71× |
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

[`examples/rate-limiter`](examples/rate-limiter) is an original circuit of 24 NAND and 2 LATCH that allows 3 calls per window. [`RateLimitedVault.sol`](examples/rate-limiter/RateLimitedVault.sol) uses it to limit withdrawals, in both modes, with one shared counter. Its tests mint, tape out and use the circuit on a local fork. This is the circuit that is [live on mainnet](#live-on-x-layer-mainnet).

The mainnet scripts **simulate by default** and print the cost, about 0.0027 OKB in total:

```sh
node scripts/tapeout-rate-limiter.mjs
node scripts/deploy-example.mjs
```

Sending real transactions needs all three of `--broadcast`, `CONFIRM_MAINNET=yes` and `PINOUT_WALLET` (a key file kept outside the repo). The scripts stop if a fee has risen or the gas price is above 0.05 gwei.

`deployments/xlayer.json` records our tape-out, and the scripts will not repeat it. Remove that file to tape out your own.

## Limits

- 256 inputs, 256 outputs and 256 state bits.
- Compiled mode stops at 1,000 gates. Live mode still works.
- Compiled mode copies a circuit's logic. If someone else designed it, check that you may reuse it.
- Generated code is not audited. Run its test before you deploy.

## Project layout

`src/core` library, `src/cli` command line, `web` site, `examples` generated output, `scripts` mainnet and maintenance scripts.

Built for X Layer TapeOut Accelerate. Unofficial community tool. [MIT](LICENSE) © Mateen Abbas. Fonts in `public/fonts` are under the SIL Open Font License.
