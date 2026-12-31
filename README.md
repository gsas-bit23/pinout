# Pinout

**Call any TapeOut circuit on X Layer from Solidity, JavaScript or TypeScript, by name.**

![The Pinout landing page: call any TapeOut circuit from Solidity, JavaScript or TypeScript, by name](docs-media/landing.webp)

[Generator](https://pinout-one.vercel.app/app/) · [Play](https://pinout-one.vercel.app/play/) · [Check](https://pinout-one.vercel.app/check/) · [Share (`/c/`)](https://pinout-one.vercel.app/c/) · [Docs](https://pinout-one.vercel.app/docs/)

Follow Pinout on X: [@p_inout](https://x.com/p_inout)

TapeOut circuits take and return TAP-02 packed bytes (LSB-first). Put one pin in the wrong place and the call still succeeds, with the wrong answer. Builders have [reported exactly this](https://github.com/TapeOutProtocol/TAPs/issues/44).

Pinout reads any live circuit from X Layer (chain 196), lets you name its pins, try values against the real netlist, and generate typed **Solidity**, **TypeScript**, and **JavaScript** code—plus Foundry tests checked against mainnet. It also includes shareable circuit pages, an interactive 3D Play mode, and a read-only circuit checker. Everything on the site is read-only, bilingual (EN / 中文), and never connects a wallet.

```solidity
// by hand
bytes memory y = cpu.eval(13, hex"b0045901"); // hex"090600" ... which is?

// with Pinout (Solidity)
import {Adder16Pinout as Adder} from "./Adder16Pinout.sol";
uint24 sum = Adder.eval(Adder.Inputs({a: 1200, b: 345})).sum; // 1545
```

```ts
// with Pinout (TypeScript / JavaScript — zero dependencies, browser or Node 18+)
import { evaluate } from "./Adder16Pinout.ts";
const { sum } = await evaluate({ a: 1200, b: 345 }); // 1545n
```

## Website routes

Live at `https://pinout-one.vercel.app` (built with Vite multi-page HTML + Preact; EN / 中文 switch via UI or `?lang=zh`):

| Route | What it does |
|---|---|
| `/` | Landing page with interactive hero pin-mapping stage (`Adder16 #13`, `Limiter #1023`), mainnet proof, and measured gas comparison. |
| `/app/` | **Generator**: load any X Layer circuit by processor number or `0x` address + circuit id (or pick one of 5 built-in examples, or import `pins.json`), name/reorder pins, run inputs locally or verify read-only on chain, generate Solidity / TypeScript / JavaScript / Foundry test / `pins.json` / README, and measure live vs. compiled gas. |
| `/c/` | **Shareable circuit pages**: open any circuit with plain-language pin names encoded in the URL (`/c/?p=39&c=13&n=v1~Adder16~a.0.16u-b.16.16u~sum.0.17u`), try ordinary numbers locally, and verify answers read-only on X Layer (`eval` or `step`). Unnamed circuits load with default bit names and a link to name them in `/app/`. |
| `/play/` | **Play**: 6 guided puzzles plus free play across 5 real X Layer chips (`sevenseg`, `adder`, `multiplier`, `limiter`, `counter`), driven by real TAP-02 netlists with real-time Three.js WebGL 3D reactive chips (meshopt-compressed GLB models). |
| `/check/` | **Check a circuit**: read-only fact sheet for any X Layer circuit—accepts a processor + circuit id, a pair (`39, 13`), or a Pinout link (`/c/`, `/app/`, `/check/`; never guesses third-party URLs). Shows size, live X Layer execution check (`eval` / 4-beat `step`), interactive runner, copy & same-function comparison against a pinned snapshot, direct `REF` sub-circuits, and current ERC-721 holder (`ownerOf`). |
| `/docs/` | 11 documentation pages: [Quick start](https://pinout-one.vercel.app/docs/), [JavaScript & TS](https://pinout-one.vercel.app/docs/javascript), [Share links](https://pinout-one.vercel.app/docs/share), [Play mode](https://pinout-one.vercel.app/docs/play), [Check a circuit](https://pinout-one.vercel.app/docs/check), [Command line](https://pinout-one.vercel.app/docs/cli), [Live or compiled](https://pinout-one.vercel.app/docs/modes), [Memory](https://pinout-one.vercel.app/docs/memory), [Circuit 1023](https://pinout-one.vercel.app/docs/live), [Pins and packing](https://pinout-one.vercel.app/docs/pins), and [Limits and safety](https://pinout-one.vercel.app/docs/limits). |

## Quick start

**In the browser:** open the [generator](https://pinout-one.vercel.app/app/), pick an example or enter a processor and circuit id, name the pins, test values, and copy or download the generated **Solidity**, **TypeScript**, **JavaScript**, Foundry test, or `pins.json`. Click **Share link** to generate a `/c/` page with your pin names. No wallet needed.

**In a terminal** (Node 20+):

```sh
npx github:gsas-bit23/pinout inspect 39 13
npx github:gsas-bit23/pinout gen 39 13 --name Adder16 --out ./src/adder
npx github:gsas-bit23/pinout gen --netlist circuit.json --profile pins.json --out ./src/local
npx github:gsas-bit23/pinout gas 39 13
```

CLI `gen` writes four Solidity-focused files: `<Name>Pinout.sol`, `<Name>Pinout.t.sol`, `pins.json` (following the shape proposed in [TAPs #44](https://github.com/TapeOutProtocol/TAPs/issues/44)), and a `README.md` snippet. Reuse saved names with `--profile pins.json`, customize the test import path with `--import`, or point at another X Layer RPC with `--rpc`. TypeScript (`.ts`) and JavaScript (`.js`) modules are generated in the web app (`/app/`) or programmatically via `generateJs()` from `src/core`.

## JavaScript & TypeScript output

Alongside the Solidity library, the web generator (and `generateJs()` in `src/core/generate-js.ts`) outputs standalone `.ts` and `.js` modules with **zero external dependencies** for modern browsers and Node.js 18+:

- Uses standard `fetch` JSON-RPC (`eth_call`) against public X Layer RPCs (`https://rpc.xlayer.tech`, fallback `https://xlayerrpc.okx.com`), overridable per call via `{ rpcUrl, fetch }`.
- Combinational circuits export `evaluate(inputs, options?)` and `evaluateAt(processor, circuitId, inputs, options?)`.
- Stateful circuits (with `LATCH` elements) export `step(state, inputs, options?)`, `stepAt(...)`, and `unpackState(state)` when state pins are named.
- Enforces the same TAP-02 LSB-first bit packing and width bounds as Solidity: negative numbers, non-safe integers, wrong types, or out-of-range values throw `PinOverflowError` instead of truncating.

```ts
import { step, unpackState } from "./RateLimiter1023Pinout.ts";

const beat1 = await step(0n, { call: true, newWindow: false });
beat1.outputs.allow;                  // true
unpackState(beat1.newState).used;     // 1n
```

## Check a circuit (`/check/`)

`/check/` is a read-only verifier that shows verifiable on-chain facts only (no scores, prices, or financial advice):

- **Size & netlist:** input bits, output bits, NAND gates, latches, and raw netlist byte length.
- **Live X Layer execution:** runs read-only `eval` on up to 4 deterministic vectors (`0`, all-ones, alternating bit patterns) or a 4-beat `step` sequence from state `0`, comparing every on-chain reply against local TAP-02 netlist evaluation.
- **Copies & same-function comparison:** compares against the pinned snapshot in [`data/compare-set.json`](data/compare-set.json) (48 circuits across processors `0`, `12`, `29`, `39`, `41`, and `222` at X Layer block `79,836,841`). Reports exact `keccak256(netlist)` matches and—when `nIn + nState <= 16`—exhaustive truth-table / single-beat transition-table `keccak256` matches across all `2^(nIn + nState)` combinations (up to 65,536). Always reports the exact snapshot size and block number, and never claims uniqueness across all of X Layer.
- **Sub-circuits & holder:** lists direct `REF` sub-circuits with gate counts and links to check each one, plus current ERC-721 `ownerOf` linked to OKLink when available.

## Live on X Layer mainnet

We taped out our own circuit with this repo: a rate limiter that allows 3 calls per window, and a vault that uses it.
[Load it in the generator](https://pinout-one.vercel.app/app/?p=222&c=1023) · [Open its share page](https://pinout-one.vercel.app/c/?p=222&c=1023) · [Check it](https://pinout-one.vercel.app/check/?p=222&c=1023).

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

## Live and compiled mode

In Solidity libraries generated by Pinout:

- **Live** (`eval`, `step`, plus `evalAt`, `stepAt`) calls the circuit on chain. This is the default.
- **Compiled** (`evalCompiled`, `stepCompiled`) inlines the flattened gate netlist as pure Solidity assembly, for loops, hooks, and `pure` functions. It does not call the circuit.

| Circuit | Gates | Live gas | Compiled gas | Less gas |
|---|---:|---:|---:|---:|
| Seven-segment decoder (39 #5) | 93 | 242,893 | 4,528 | 54× |
| 8 × 8-bit multiplier (39 #12) | 652 | 1,509,389 | 25,236 | 60× |
| 16-bit adder (39 #13) | 447 | 1,054,725 | 20,043 | 53× |
| Rate limiter (222 #1023) | 26 | 92,404 | 1,304 | 71× |
| Counter with memory (0 #4) | 10 | 95,243 | 480 | 198× |

Measured on X Layer block `77,588,977` (`2026-12-04`) via single-`eth_call` state-override harnesses with `node scripts/measure-examples.mjs`. Every sampled answer matched. Gas is cheap on X Layer, so the point of compiled mode is fitting inside gas limits, not saving money. In the web generator, the 5 built-in examples use precompiled harnesses (`data/harnesses.json`); custom circuits load self-hosted `soljson.js` in a Web Worker.

## Tests and development

```sh
git clone --recursive https://github.com/gsas-bit23/pinout && cd pinout && npm install
npm test                # 118 Vitest tests across 14 files (core, JS/TS, share, play, check, i18n, a11y, live RPC)
npm run test:offline    # 100 offline Vitest tests (PINOUT_OFFLINE=1, skips live X Layer RPC checks)
npm run test:forge      # 49 Foundry tests across 10 suites against an X Layer mainnet fork
npm run typecheck       # tsc --noEmit
npm run build           # copy self-hosted solc + Vite multi-page build to web-dist/
npm run build:cli       # bundle src/cli/main.ts to bin/pinout.mjs
```

- **167 tests** total (118 Vitest + 49 Foundry):
  - The TAP-02 evaluator passes every [official TAP-02 vector](test/fixtures/tap-02-vectors.json) and matches live `eval` and `step` on X Layer (including `LATCH` memory and `REF` sub-circuits).
  - Each generated Foundry suite compares three independent answers: the live circuit on chain, the compiled Solidity code, and the TypeScript evaluator, plus fuzz round-trip tests and overflow checks.
  - Web suites cover `/app/`, `/c/`, `/play/` (including 3D reactive state and GLB asset budgets), `/check/`, EN/中文 i18n, internal link integrity, and `axe-core` accessibility checks.
  - `test/live.test.ts` checks live circuits, gas measurement, saved netlists, all 48 `data/compare-set.json` netlist hashes, and the deployed vault bytecode against X Layer mainnet.

## Example: a rate-limited vault

[`examples/rate-limiter`](examples/rate-limiter) is an original circuit of 24 NAND and 2 LATCH that allows 3 calls per window. [`RateLimitedVault.sol`](examples/rate-limiter/RateLimitedVault.sol) uses it to limit withdrawals, in both modes, with one shared counter. Its tests mint, tape out, and use the circuit on a local fork. This is the circuit that is [live on mainnet](#live-on-x-layer-mainnet).

The mainnet scripts **simulate by default** and print the cost, about 0.0027 OKB in total:

```sh
node scripts/tapeout-rate-limiter.mjs
node scripts/deploy-example.mjs
```

Sending real transactions needs all three of `--broadcast`, `CONFIRM_MAINNET=yes`, and `PINOUT_WALLET` (a key file kept outside the repo). The scripts stop if a fee has risen or the gas price is above `0.05 gwei`.

`deployments/xlayer.json` records our tape-out, and the scripts will not repeat it. Remove that file to tape out your own.

## Limits and safety

- **Pin width:** up to **256** inputs, **256** outputs, and **256** state bits for code generation (`MAX_WORD = 256`).
- **Reading circuits:** up to **50,000** flattened gates (`MAX_FLAT_GATES`) and `REF` nesting depth up to **16** (`MAX_REF_DEPTH`).
- **Compiled Solidity mode:** stops at **1,000** gates (`MAX_COMPILED_GATES`) to avoid contract size limits. Live mode and JS/TS output still work.
- **Copy / same-function check (`/check/`):** exact netlist hash comparison always runs against the pinned snapshot (`data/compare-set.json`, 48 circuits); exhaustive same-function comparison runs only when `nIn + nState <= 16` (up to 65,536 combinations).
- **URL & input bounds:** shareable `n=` pin payloads are capped at **2,048** characters and strictly validated against the live circuit shape; `/check/` pasted input is capped at **3,072** characters.
- **Read-only & safety:** Pinout never connects a wallet, signs, or sends transactions. Pin names are your own reading of a circuit, not a proof of behavior. Compiled mode copies a circuit's logic—check reuse rights if someone else designed it. Generated code is not audited; run its tests before deploying.

## Project layout

| Path | Contents |
|---|---|
| `src/core/` | TAP-02 netlist decoder/flattener/evaluator (`netlist.ts`), pin profiles (`profile.ts`), Solidity + Foundry generator (`generate.ts`), zero-dependency TS/JS generator (`generate-js.ts`), share URL codec (`share.ts`), X Layer read-only RPC client (`chain.ts`), gas harness/measurement (`gas.ts`), and `/check/` parser, copy/behavior comparator, and on-chain checker (`check-input.ts`, `compare.ts`, `onchain-check.ts`). |
| `src/cli/` & `bin/` | Node CLI source (`src/cli/main.ts`) and bundled executable (`bin/pinout.mjs`). |
| `web/` | Multi-page Vite site: landing (`index.html`), build-time partials (`parts.ts`, `partials/`), EN/中文 i18n (`i18n.ts`), generator (`/app/`), shareable circuit viewer (`/c/`), Play puzzles & Three.js WebGL reactive chips (`/play/`), circuit checker (`/check/`), and 11 docs pages (`/docs/`). |
| `examples/` | Generated Solidity libraries, Foundry tests, `pins.json`, and the `rate-limiter` / `rate-limiter-live` vault examples. |
| `data/` | Pinned snapshots used by the site and tests: `gas.json`, `harnesses.json`, `netlists.json`, `compare-set.json`, `checks.json`. |
| `deployments/` | Mainnet deployment record (`xlayer.json`) for circuit #1023 and `RateLimitedVault`. |
| `scripts/` | Read-only maintenance scripts (`measure-examples.mjs`, `save-netlists.mjs`, `build-compare-set.mjs`, `gen-examples.sh`, `copy-solc.mjs`) and guarded mainnet scripts (`tapeout-rate-limiter.mjs`, `deploy-example.mjs`, `plan.mjs`, `mainnet.mjs`, `new-wallet.mjs`). |
| `art/` | Blender 4.5 Python scripts for rendering site media and exporting the 5 `/play/` 3D GLB chip models. |
| `public/` | Static assets: self-hosted fonts (`fonts/`), 3D videos/posters (`media/`), Play GLB models (`models/play/`), icons/OG image, and `solc-worker.js`. |
| `docs-media/` | README screenshot (`landing.webp`). |
| `test/` | 14 Vitest test files and TAP-02 / netlist fixtures (`test/fixtures/`). |

Built for X Layer TapeOut Accelerate. Unofficial community tool. [MIT](LICENSE) © Mateen Abbas. Fonts in `public/fonts` are under the SIL Open Font License.
