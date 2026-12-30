import type { CheckInputErrorCode } from '../../src/core/check-input.ts'
import type { UILang } from '../i18n.ts'

export function translateCheckInputError(code: CheckInputErrorCode, fallback: string, lang: UILang): string {
  if (lang === 'en') return fallback
  switch (code) {
    case 'empty':
      return '请粘贴 Pinout 链接，或输入处理器编号与电路 ID。'
    case 'too_long':
      return '粘贴内容过长，请缩短后重试。'
    case 'unknown_url':
      return '暂无法验证来自其他网站的链接，请直接输入处理器编号（或 0x 地址）与电路 ID。'
    case 'unrecognized':
      return '未能识别该输入。请输入处理器编号（或 0x 地址）与电路 ID，或粘贴 Pinout 链接。'
    case 'missing_processor':
      return '缺少处理器编号或 0x 合约地址。'
    case 'missing_circuit':
      return '缺少电路 ID。'
    case 'bad_processor':
      return '处理器必须是数字编号（如 39）或 0x 地址。'
    case 'bad_circuit':
      return '电路 ID 必须是非负整数。'
    case 'pins_too_long':
      return '链接中的引脚数据过长，无法安全解析。'
    case 'pins_malformed':
      return '链接中的引脚格式无效或已损坏。'
    case 'pins_invalid':
      return '链接中的引脚存在名称非法、重复、重叠或超出范围的问题。'
  }
}

const fmt = (n: number) => n.toLocaleString('en')

export const CHECK_TEXT = {
  en: {
    eyebrow: 'X Layer · Read-only · Free · No wallet',
    title: 'Check before you buy',
    lead: 'Inspect any TapeOut circuit on X Layer. Plain facts from the real netlist and read-only calls — no wallet, no sign-up.',
    formAria: 'Check a circuit',
    pasteLabel: 'Paste a Pinout link or "processor, circuit"',
    pastePlaceholder: '/c/?p=39&c=13  or  39, 13',
    pasteBtn: 'Check',
    orEnter: 'Or enter processor and circuit id',
    procLabel: 'Processor number or 0x address',
    cidLabel: 'Circuit id',
    checkBtn: 'Check circuit',
    checkingBtn: 'Checking…',
    samplesLabel: 'Real circuits to try',
    docsLink: 'What this check covers',
    reading: 'Reading the real circuit from X Layer…',
    loadErrorTitle: 'Could not read this circuit',
    tryAgain: 'Try again',
    resultEyebrow: (proc: string, id: string) => `X Layer · Processor ${proc} · Circuit #${id}`,
    copyLink: 'Copy link',
    circuitPage: 'Circuit page',
    openInGenerator: 'Open in generator',
    pinsIgnoredNote: 'The pin names in that link did not fit this circuit, so default bit names are shown.',
    unnamedTitle: 'Pins not named yet',
    unnamedBody: 'No pin names were given for this circuit, so raw bits are shown with default names.',
    nameInGenerator: 'Name pins in generator →',
    // Section 1: Size & Holder
    sizeTitle: 'Size',
    inputsLabel: 'Inputs',
    outputsLabel: 'Outputs',
    nandLabel: 'NAND gates',
    latchesLabel: 'Latches',
    memoryYes: (n: number) => `${fmt(n)} · Has memory`,
    memoryNo: '0 · No memory',
    bytesLabel: 'Netlist bytes',
    holderLabel: 'Current holder',
    bitsUnit: (n: number) => `${fmt(n)} ${n === 1 ? 'bit' : 'bits'}`,
    // Section 2: Does it run
    runTitle: 'Does it run on X Layer',
    runChecking: 'Running read-only checks on X Layer…',
    runMatch: (matched: number, total: number) =>
      `X Layer gave the same answer as the circuit's own design in ${matched} of ${total} checks.`,
    runMismatch: (matched: number, total: number) =>
      `X Layer matched the circuit's own design in ${matched} of ${total} checks (${total - matched} differed).`,
    runError: (detail: string) => `On-chain check did not finish: ${detail}`,
    runDetails: 'Show checked inputs',
    runColInput: 'Input bytes',
    runColState: 'State',
    runColLocal: 'Design',
    runColChain: 'X Layer',
    runColMatch: 'Match',
    runYes: 'Same',
    runNo: 'Differs',
    // Section 4: Copies
    copiesTitle: 'Copies',
    copyExactPrefix: 'Exact byte-for-byte copy of',
    copySameFnPrefix: 'Computes the same function as',
    copyDiffBytesNote: '(different bytes)',
    copyAlsoSameFn: 'Also computes the same function (different bytes) as',
    copyNoMatch: (n: number) => `No match among the ${fmt(n)} circuits we compared.`,
    copyNotDoneHeadline: (n: number) =>
      `No exact byte match among the ${fmt(n)} circuits we compared. Same-function check not done.`,
    copyNotDoneReason: (bits: number) =>
      `Exhaustive same-function check runs up to 16 combined input and state bits (this circuit has ${bits}).`,
    copyScope: (n: number, block: number) =>
      `Scope: of the ${fmt(n)} circuits we compared (snapshot at block ${fmt(block)}).`,
    copyMore: (extra: number) => `+ ${fmt(extra)} more`,
    // Section 5: Builds on
    buildsTitle: 'Builds on',
    buildsNone: 'Does not build on other circuits.',
    buildsGates: (nand: number, latch: number) =>
      latch > 0 ? `${fmt(nand)} NAND · ${fmt(latch)} LATCH` : `${fmt(nand)} NAND`,
    buildsPins: (nIn: number, nOut: number) => `${nIn} in → ${nOut} out`,
    // Section 7: Things to check yourself
    selfCheckTitle: 'Things to check yourself',
    selfCheckItems: (n: number, block: number) => [
      'If pins are not named here, ask the current holder or listing what each input and output represents.',
      'Confirm the processor address, circuit id, and pin counts match the listing you are reviewing.',
      `The copy comparison only covers ${fmt(n)} sampled circuits (snapshot at block ${fmt(block)}); other copies may exist on X Layer.`,
      'Check the current holder address directly on OKLink before making any arrangement.',
    ],
  },
  zh: {
    eyebrow: 'X Layer · 只读查询 · 免费 · 无需钱包',
    title: '购买前检查',
    lead: '查看任意 X Layer 上的 TapeOut 电路：直接读取真实网表并进行只读验证，呈现客观事实。免费、无需钱包。',
    formAria: '检查电路',
    pasteLabel: '粘贴 Pinout 链接或“处理器, 电路”',
    pastePlaceholder: '/c/?p=39&c=13 或 39, 13',
    pasteBtn: '检查',
    orEnter: '或直接输入处理器与电路 ID',
    procLabel: '处理器编号或 0x 地址',
    cidLabel: '电路 ID',
    checkBtn: '检查电路',
    checkingBtn: '正在检查…',
    samplesLabel: '真实链上电路样本',
    docsLink: '了解检查项说明',
    reading: '正在从 X Layer 读取真实电路…',
    loadErrorTitle: '无法读取该电路',
    tryAgain: '重试',
    resultEyebrow: (proc: string, id: string) => `X Layer · 处理器 ${proc} · 电路 #${id}`,
    copyLink: '复制链接',
    circuitPage: '打开电路页',
    openInGenerator: '在生成器中打开',
    pinsIgnoredNote: '该链接中的引脚名称与当前电路不匹配，已改为显示默认位名称。',
    unnamedTitle: '引脚尚未命名',
    unnamedBody: '未提供该电路的引脚名称，当前以默认位名称显示。',
    nameInGenerator: '去生成器命名引脚 →',
    // Section 1: Size & Holder
    sizeTitle: '规模与信息',
    inputsLabel: '输入',
    outputsLabel: '输出',
    nandLabel: 'NAND 门',
    latchesLabel: '锁存器',
    memoryYes: (n: number) => `${fmt(n)} 个 · 带记忆`,
    memoryNo: '0 个 · 无记忆',
    bytesLabel: '网表字节数',
    holderLabel: '当前持有人',
    bitsUnit: (n: number) => `${fmt(n)} 位`,
    // Section 2: Does it run
    runTitle: '能否在 X Layer 上运行',
    runChecking: '正在 X Layer 上进行只读运行测试…',
    runMatch: (matched: number, total: number) =>
      `在 ${matched} / ${total} 项测试中，X Layer 返回的结果与电路自身网表设计完全一致。`,
    runMismatch: (matched: number, total: number) =>
      `在 ${total} 项测试中，X Layer 与电路网表设计一致 ${matched} 项（有 ${total - matched} 项不一致）。`,
    runError: (detail: string) => `链上运行测试未完成：${detail}`,
    runDetails: '查看已测输入与结果',
    runColInput: '输入字节',
    runColState: '状态',
    runColLocal: '网表计算',
    runColChain: 'X Layer 返回',
    runColMatch: '比对',
    runYes: '一致',
    runNo: '不一致',
    // Section 4: Copies
    copiesTitle: '复制与同功能比对',
    copyExactPrefix: '字节完全相同的副本：',
    copySameFnPrefix: '计算相同功能（字节不同）：',
    copyDiffBytesNote: '（字节不同）',
    copyAlsoSameFn: '同时与以下电路功能相同（字节不同）：',
    copyNoMatch: (n: number) => `在已比对的 ${fmt(n)} 个电路中未找到匹配项。`,
    copyNotDoneHeadline: (n: number) =>
      `在已比对的 ${fmt(n)} 个电路中未找到字节完全相同的副本；未执行穷举同功能比对。`,
    copyNotDoneReason: (bits: number) =>
      `穷举真值表/状态转移比对仅在输入与状态总位数不超过 16 位时执行（当前电路为 ${bits} 位）。`,
    copyScope: (n: number, block: number) =>
      `比对范围：已比对的 ${fmt(n)} 个电路（区块 ${fmt(block)} 快照）。`,
    copyMore: (extra: number) => `另有 ${fmt(extra)} 个`,
    // Section 5: Builds on
    buildsTitle: '依赖的子电路',
    buildsNone: '未引用其他子电路。',
    buildsGates: (nand: number, latch: number) =>
      latch > 0 ? `${fmt(nand)} NAND · ${fmt(latch)} LATCH` : `${fmt(nand)} NAND`,
    buildsPins: (nIn: number, nOut: number) => `${nIn} 输入 → ${nOut} 输出`,
    // Section 7: Things to check yourself
    selfCheckTitle: '请自行核对的事项',
    selfCheckItems: (n: number, block: number) => [
      '如果引脚尚未命名，请向当前持有人或挂单方确认各输入、输出位的具体含义。',
      '核对处理器地址、电路 ID 与引脚数量是否与你正在查看的信息一致。',
      `复制比对仅覆盖区块 ${fmt(block)} 快照中的 ${fmt(n)} 个电路，X Layer 上可能存在其他副本。`,
      '在做出任何安排前，请直接在 OKLink 上核查当前持有人地址。',
    ],
  },
} as const
