import type { Pin } from '../../src/core/profile.ts'
import type { ShareErrorCode } from '../../src/core/share.ts'
import type { UILang } from '../i18n.ts'
import { rangeHint } from '../app/tryit.ts'

export function describePin(pin: Pin, lang: UILang): string {
  if (pin.type === 'boolean') {
    return lang === 'zh' ? '开 / 关（1 位）' : 'On / Off switch (1 bit)'
  }
  const range = rangeHint(pin.bitWidth)
  return lang === 'zh' ? `整数 ${range}（${pin.bitWidth} 位）` : `Whole number ${range} (${pin.bitWidth} bits)`
}

export function translateShareError(code: ShareErrorCode, fallback: string, lang: UILang): string {
  if (lang === 'en') return fallback
  switch (code) {
    case 'missing_processor':
      return '链接缺少处理器编号或 0x 合约地址。'
    case 'missing_circuit':
      return '链接缺少电路 ID。'
    case 'bad_processor':
      return '链接中的处理器必须是数字编号（如 39）或 0x 地址。'
    case 'bad_circuit':
      return '链接中的电路 ID 必须是非负整数。'
    case 'pins_too_long':
      return '链接中的引脚数据过长，无法安全解析。'
    case 'pins_malformed':
      return '链接中的引脚格式无效或已损坏。'
    case 'pins_invalid':
      return '链接中的引脚存在名称非法、重复、重叠或超出范围的问题。'
  }
}

export const SHARE_TEXT = {
  en: {
    eyebrow: (proc: string, id: string) => `X Layer · Processor ${proc} · Circuit #${id}`,
    pickerEyebrow: 'Shareable circuit page · Free · No wallet',
    pickerTitle: 'Open any X Layer circuit',
    pickerLead: 'Inspect what goes in and what comes out, test it with ordinary numbers, and share a link that keeps your pin names.',
    openBtn: 'Open circuit',
    examplesTitle: 'Featured circuits',
    copyLink: 'Copy link',
    openInGenerator: 'Open in generator',
    checkBeforeBuy: 'Check before you buy',
    tryAgain: 'Try again',
    playLink: 'Try in Play mode',
    docsLink: 'How share links work',
    reading: 'Reading the real circuit from X Layer…',
    unnamedTitle: 'Pins not named yet',
    unnamedBody: 'This link did not include pin names, so raw bits are shown with default names. You can name them in the generator and share a named link.',
    nameInGenerator: 'Name pins in generator →',
    whatGoesIn: 'What goes in',
    whatComesOut: 'What comes out',
    noInputsPlain: 'No inputs — this circuit runs on its own memory.',
    memoryNote: (count: number, names: string) =>
      names
        ? `Memory: ${count} ${count === 1 ? 'latch' : 'latches'} (${names}). It remembers values between steps.`
        : `Memory: ${count} ${count === 1 ? 'latch' : 'latches'}. It remembers values between steps.`,
    factProcessor: 'Processor',
    factCircuit: 'Circuit ID',
    factPins: 'Pins',
    factGates: 'Gates',
    factMode: 'Behavior',
    modeComb: 'Instant (combinational)',
    modeStateful: (n: number) => `Has memory (${n} ${n === 1 ? 'latch' : 'latches'})`,
    bitSingle: (b: number) => `bit ${b}`,
    bitRange: (a: number, b: number) => `bits ${a}–${b}`,
    badLinkTitle: 'This circuit link cannot be opened',
    badLinkHint: 'Check the processor number, circuit id, and pin list, or pick one of the live circuits below.',
    mismatchPinsMsg: (detail: string) => `The pin names in this link do not fit this circuit: ${detail}`,
    verifyStepNote: 'Verifies this beat against the live X Layer processor via read-only eth_call.',
    tryVerifyStateMatch: 'Matches the live circuit (outputs & next state)',
    tryVerifyStateMismatch: 'Differs from the live circuit',
  },
  zh: {
    eyebrow: (proc: string, id: string) => `X Layer · 处理器 ${proc} · 电路 #${id}`,
    pickerEyebrow: '可分享电路页 · 免费 · 无需钱包',
    pickerTitle: '打开任意 X Layer 电路',
    pickerLead: '用通俗语言查看电路的输入和输出，直接用常规数字试运行，并生成携带引脚名称的分享链接。',
    openBtn: '打开电路',
    examplesTitle: '精选链上电路',
    copyLink: '复制链接',
    openInGenerator: '在生成器中打开',
    checkBeforeBuy: '购买前检查',
    tryAgain: '重试',
    playLink: '进入玩电路模式',
    docsLink: '了解分享链接',
    reading: '正在从 X Layer 读取真实电路…',
    unnamedTitle: '引脚尚未命名',
    unnamedBody: '该链接未附带引脚名称，因此当前以默认位名称显示。你可以在生成器中命名引脚并重新生成分享链接。',
    nameInGenerator: '去生成器命名引脚 →',
    whatGoesIn: '输入内容',
    whatComesOut: '输出结果',
    noInputsPlain: '无输入引脚 —— 该电路依靠自身记忆运行。',
    memoryNote: (count: number, names: string) =>
      names
        ? `状态记忆：${count} 个锁存器（${names}），会在每一步之间记住状态。`
        : `状态记忆：${count} 个锁存器，会在每一步之间记住状态。`,
    factProcessor: '处理器',
    factCircuit: '电路 ID',
    factPins: '引脚数量',
    factGates: '逻辑门',
    factMode: '电路类型',
    modeComb: '即时计算（组合电路）',
    modeStateful: (n: number) => `带记忆（${n} 个锁存器）`,
    bitSingle: (b: number) => `第 ${b} 位`,
    bitRange: (a: number, b: number) => `第 ${a}–${b} 位`,
    badLinkTitle: '无法打开该电路链接',
    badLinkHint: '请检查处理器编号、电路 ID 和引脚参数，或直接打开下方任意链上电路。',
    mismatchPinsMsg: (detail: string) => `链接中的引脚名称与该电路不匹配：${detail}`,
    verifyStepNote: '通过只读 eth_call 与 X Layer 链上处理器比对当前拍的结果。',
    tryVerifyStateMatch: '与链上实时电路一致（输出与下一状态均匹配）',
    tryVerifyStateMismatch: '与链上实时电路不一致',
  },
} as const
