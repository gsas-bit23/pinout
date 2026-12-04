#!/usr/bin/env bash
# Regenerates every example from live mainnet netlists (read-only).
set -euo pipefail
cd "$(dirname "$0")/.."
gen() { node bin/pinout.mjs gen "$2" "$3" --profile "examples/$1/pins.json" --out "examples/$1"; }
gen seven-segment 39 5
gen adder16 39 13
gen multiplier8 39 12
gen mod3-counter 0 4
gen processor12-5 12 5
gen processor29-6 29 6
gen rate-limiter-live 222 1023
node bin/pinout.mjs gen --netlist examples/rate-limiter/netlist.json --profile examples/rate-limiter/pins.json --out examples/rate-limiter
