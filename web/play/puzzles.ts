// Real-circuit puzzle definitions and evaluation helpers for /play/.
// Every answer is computed from the real TAP-02 netlist via evaluate() — never faked.
import { evaluate, type FlatCircuit } from '../../src/core/netlist.ts'

export type PlayCircuitId = 'sevenseg' | 'adder' | 'multiplier' | 'limiter' | 'counter'

export interface PlayCircuitMeta {
  id: PlayCircuitId
  processor: string
  circuitId: string
  titleEn: string
  titleZh: string
  shortEn: string
  shortZh: string
  poster: string
  webm: string
  mp4: string
  stateful: boolean
}

export const PLAY_CIRCUITS: Record<PlayCircuitId, PlayCircuitMeta> = {
  sevenseg: {
    id: 'sevenseg',
    processor: '39',
    circuitId: '5',
    titleEn: 'Number Display',
    titleZh: '数字显示屏',
    shortEn: '4 switches light up 7 display bars.',
    shortZh: '4 个开关控制 7 条发光显示段。',
    poster: '/media/ex-sevenseg-poster.webp',
    webm: '/media/ex-sevenseg.webm',
    mp4: '/media/ex-sevenseg.mp4',
    stateful: false,
  },
  adder: {
    id: 'adder',
    processor: '39',
    circuitId: '13',
    titleEn: 'Adding Chip',
    titleZh: '加法芯片',
    shortEn: 'Adds two numbers made from switches.',
    shortZh: '把两组开关拼出的数字加在一起。',
    poster: '/media/ex-adder-poster.webp',
    webm: '/media/ex-adder.webm',
    mp4: '/media/ex-adder.mp4',
    stateful: false,
  },
  multiplier: {
    id: 'multiplier',
    processor: '39',
    circuitId: '12',
    titleEn: 'Multiplying Chip',
    titleZh: '乘法芯片',
    shortEn: 'Multiplies two numbers made from switches.',
    shortZh: '把两组开关拼出的数字相乘。',
    poster: '/media/ex-multiplier-poster.webp',
    webm: '/media/ex-multiplier.webm',
    mp4: '/media/ex-multiplier.mp4',
    stateful: false,
  },
  limiter: {
    id: 'limiter',
    processor: '222',
    circuitId: '1023',
    titleEn: 'Door Guard',
    titleZh: '门禁限流芯片',
    shortEn: 'Remembers your knocks—3 yeses, then NO.',
    shortZh: '会记住你敲了几次门：通过 3 次后就会拒绝。',
    poster: '/media/ex-limiter-poster.webp',
    webm: '/media/ex-limiter.webm',
    mp4: '/media/ex-limiter.mp4',
    stateful: true,
  },
  counter: {
    id: 'counter',
    processor: '0',
    circuitId: '4',
    titleEn: 'Memory Blinker',
    titleZh: '记忆闪烁器',
    shortEn: 'No switches—counts 0, 1, 2 in its memory and blinks.',
    shortZh: '没有开关，靠记忆从 0 数到 2，每三拍闪一次。',
    poster: '/media/ex-counter-poster.webp',
    webm: '/media/ex-counter.webm',
    mp4: '/media/ex-counter.mp4',
    stateful: true,
  },
}

export const PLAY_CIRCUIT_LIST: PlayCircuitMeta[] = [
  PLAY_CIRCUITS.sevenseg,
  PLAY_CIRCUITS.adder,
  PLAY_CIRCUITS.multiplier,
  PLAY_CIRCUITS.limiter,
  PLAY_CIRCUITS.counter,
]

export interface SwitchDef {
  bit: number
  labelEn: string
  labelZh: string
  group: 'main' | 'a' | 'b'
}

export interface PuzzleCheckContext {
  flat: FlatCircuit
  inputWord: bigint
  /** Output word from the latest real evaluation (combinational or last beat). */
  outputWord: bigint | null
  /** Current state word after the latest beat. */
  stateWord: bigint
  /** Number of steps taken (for stateful circuits). */
  beat: number
  /** Input word used on the last step (for stateful circuits). */
  lastStepInput: bigint | null
}

export interface PuzzleLevel {
  id: string
  circuit: PlayCircuitId
  titleEn: string
  titleZh: string
  promptEn: string
  promptZh: string
  hintEn: string
  hintZh: string
  successEn: string
  successZh: string
  switches: SwitchDef[]
  /** Initial input word when entering the puzzle. */
  initialInput: bigint
  /** Evaluates whether the player has solved the puzzle using ONLY the real circuit output. */
  isSolved: (ctx: PuzzleCheckContext) => boolean
}

const BIT_SWITCHES_4 = (group: 'main' | 'a' | 'b', baseBit: number): SwitchDef[] => [
  { bit: baseBit + 0, labelEn: '+1', labelZh: '+1', group },
  { bit: baseBit + 1, labelEn: '+2', labelZh: '+2', group },
  { bit: baseBit + 2, labelEn: '+4', labelZh: '+4', group },
  { bit: baseBit + 3, labelEn: '+8', labelZh: '+8', group },
]

export const PUZZLE_LEVELS: PuzzleLevel[] = [
  {
    id: 'seg-7',
    circuit: 'sevenseg',
    titleEn: 'Light up the 7',
    titleZh: '点亮数字 7',
    promptEn: 'Flip the switches so the display lights up the top and right bars to show 7.',
    promptZh: '拨动开关，让显示屏点亮上方和右侧灯条，拼出数字 7。',
    hintEn: 'Add the switch numbers together: 1 + 2 + 4 makes 7.',
    hintZh: '把开关上的数字加起来：1 + 2 + 4 正好是 7。',
    successEn: 'Spot on! The real chip turned switches 1, 2, and 4 into lights a, b, and c.',
    successZh: '太棒了！真实芯片把 1、2、4 号开关变成了亮起的 a、b、c 三段灯。',
    switches: BIT_SWITCHES_4('main', 0),
    initialInput: 0n,
    isSolved: ({ flat, inputWord }) => {
      const actual = evaluate(flat, inputWord).outputs
      const target = evaluate(flat, 7n).outputs
      return actual === target
    },
  },
  {
    id: 'seg-5',
    circuit: 'sevenseg',
    titleEn: 'Make the display show 5',
    titleZh: '让屏幕显示 5',
    promptEn: 'Which switches make this real chip draw the number 5?',
    promptZh: '拨动哪几个开关，才能让真实芯片画出数字 5？',
    hintEn: 'Look at the switch labels: 1 + 4 = 5.',
    hintZh: '看看开关上的数字：1 + 4 = 5。',
    successEn: 'You got it! Switches 1 + 4 lit up segments a, c, d, f, and g to form 5.',
    successZh: '答对了！1 + 4 开关点亮了 a、c、d、f、g 五段灯条，拼出了 5。',
    switches: BIT_SWITCHES_4('main', 0),
    initialInput: 0n,
    isSolved: ({ flat, inputWord }) => {
      const actual = evaluate(flat, inputWord).outputs
      const target = evaluate(flat, 5n).outputs
      return actual === target
    },
  },
  {
    id: 'adder-10',
    circuit: 'adder',
    titleEn: 'Add up to 10',
    titleZh: '相加凑出 10',
    promptEn: 'Turn on at least one switch on Side A and one on Side B so the chip adds them to 10.',
    promptZh: '在 A 组和 B 组各至少打开一个开关，让芯片把它们加出 10。',
    hintEn: 'Try 2 + 8, 4 + 6, or 5 + 5 — any pair that adds to 10 works!',
    hintZh: '试试 2 + 8、4 + 6 或 5 + 5 —— 只要两边都大于 0 且和为 10 就能过关！',
    successEn: 'Nice adding! The 447-gate adder on X Layer computed 10 from your switches.',
    successZh: '算得真准！X Layer 上 447 个逻辑门组成的加法器算出了 10。',
    switches: [...BIT_SWITCHES_4('a', 0), ...BIT_SWITCHES_4('b', 16)],
    initialInput: 0n,
    isSolved: ({ flat, inputWord }) => {
      const a = inputWord & 0xffffn
      const b = (inputWord >> 16n) & 0xffffn
      const sum = evaluate(flat, inputWord).outputs
      return a > 0n && b > 0n && sum === 10n
    },
  },
  {
    id: 'mul-12',
    circuit: 'multiplier',
    titleEn: 'Multiply to make 12',
    titleZh: '相乘得到 12',
    promptEn: 'Make a number bigger than 1 on Side A and Side B so the chip multiplies them to 12.',
    promptZh: '在 A 组和 B 组各拼出一个大于 1 的数，让芯片相乘得到 12。',
    hintEn: 'Try 3 × 4 (1+2 on one side, 4 on the other) or 2 × 6.',
    hintZh: '试试 3 × 4（一边开 1+2，另一边开 4）或者 2 × 6。',
    successEn: 'Awesome! The real multiplier chip multiplied your two switch numbers into 12.',
    successZh: '太厉害了！真实乘法芯片把你的两个数相乘算出了 12。',
    switches: [...BIT_SWITCHES_4('a', 0), ...BIT_SWITCHES_4('b', 8)],
    initialInput: 0n,
    isSolved: ({ flat, inputWord }) => {
      const a = inputWord & 0xffn
      const b = (inputWord >> 8n) & 0xffn
      const product = evaluate(flat, inputWord).outputs
      return a > 1n && b > 1n && product === 12n
    },
  },
  {
    id: 'limiter-no',
    circuit: 'limiter',
    titleEn: 'Make the limiter say NO',
    titleZh: '让限流器说“不行”',
    promptEn: 'This chip remembers! Keep "Knock" ON and press Send pulse until its memory fills up and it says NO.',
    promptZh: '这块芯片有记忆！保持「敲门」打开并多次点击「发送脉冲」，直到它记满 3 次并对你说「不行」。',
    hintEn: 'Keep "Knock" ON and "Fresh start" OFF. Press Send pulse 4 times in a row!',
    hintZh: '保持「敲门」开启、「重新计时」关闭，连续点击 4 次「发送脉冲」！',
    successEn: 'Blocked! After 3 knocks in memory, the real X Layer rate limiter said NO.',
    successZh: '成功触发拦截！记住 3 次敲门后，X Layer 上的真实限流器说出了「不行」。',
    switches: [
      { bit: 0, labelEn: 'Knock (call)', labelZh: '敲门 (call)', group: 'main' },
      { bit: 1, labelEn: 'Fresh start (newWindow)', labelZh: '重新计时 (newWindow)', group: 'main' },
    ],
    initialInput: 1n, // Knock starts ON so kids can immediately press Send pulse
    isSolved: ({ outputWord, beat, lastStepInput }) => {
      if (beat < 1 || outputWord === null || lastStepInput === null) return false
      const called = (lastStepInput & 1n) === 1n
      const allowed = (outputWord & 1n) === 1n
      return called && !allowed
    },
  },
  {
    id: 'counter-blink',
    circuit: 'counter',
    titleEn: 'Catch the second blink',
    titleZh: '抓住第二次闪烁',
    promptEn: 'This chip has no switches—only memory! Press Next beat to watch it count 0 → 1 → 2 → 0 and blink again.',
    promptZh: '这块芯片没有开关，只有记忆！按「下一拍」看它从 0 → 1 → 2 → 0 循环计数，抓住第二次闪烁。',
    hintEn: 'Press Next beat 4 times: beat 1 blinks, beats 2 & 3 count up, and beat 4 wraps back and blinks!',
    hintZh: '一共按 4 次「下一拍」：第 1 拍闪烁，第 2、3 拍累加记忆，第 4 拍归零再次闪烁！',
    successEn: 'Blink! The chip remembered its count all the way around and flashed again on beat 4.',
    successZh: '又亮啦！芯片用锁存器记住了节拍，在第 4 拍顺利回到起点并再次闪烁。',
    switches: [],
    initialInput: 0n,
    isSolved: ({ outputWord, beat }) => {
      if (beat < 4 || outputWord === null) return false
      return (outputWord & 1n) === 1n
    },
  },
]

export function freePlaySwitchesFor(circuit: PlayCircuitId): SwitchDef[] {
  switch (circuit) {
    case 'sevenseg':
      return BIT_SWITCHES_4('main', 0)
    case 'adder':
      return [...BIT_SWITCHES_4('a', 0), ...BIT_SWITCHES_4('b', 16)]
    case 'multiplier':
      return [...BIT_SWITCHES_4('a', 0), ...BIT_SWITCHES_4('b', 8)]
    case 'limiter':
      return [
        { bit: 0, labelEn: 'Knock (call)', labelZh: '敲门 (call)', group: 'main' },
        { bit: 1, labelEn: 'Fresh start (newWindow)', labelZh: '重新计时 (newWindow)', group: 'main' },
      ]
    case 'counter':
      return []
  }
}

export function toggleBit(word: bigint, bit: number): bigint {
  return word ^ (1n << BigInt(bit))
}

export function readBit(word: bigint, bit: number): boolean {
  return ((word >> BigInt(bit)) & 1n) === 1n
}

export function runBeat(flat: FlatCircuit, inputWord: bigint, stateWord: bigint) {
  return evaluate(flat, inputWord, stateWord)
}
