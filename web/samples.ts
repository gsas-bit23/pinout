// Whole sample files for the copy button. Loaded only when the code section is near.
import library from '../examples/adder16/Adder16Pinout.sol?raw'
import test from '../examples/adder16/Adder16Pinout.t.sol?raw'
import profile from '../examples/adder16/pins.json?raw'

export const FILES: Record<string, string> = { library, test, profile }
