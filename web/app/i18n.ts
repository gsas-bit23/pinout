import { useEffect, useState } from 'preact/hooks'
import { getLang, subscribeLang, type UILang } from '../i18n.ts'
import type { PinInputError } from './tryit.ts'

export function useLang(): UILang {
  const [lang, setLangState] = useState<UILang>(getLang)
  useEffect(() => subscribeLang(setLangState), [])
  return lang
}

const EXAMPLE_ZH: Record<string, string> = {
  'Rate limiter': '限流器',
  '16-bit adder': '16 位加法器',
  'Seven-segment decoder': '七段数码管译码器',
  '8 × 8-bit multiplier': '8 × 8 位乘法器',
  'Counter with memory': '带记忆计数器',
}

export const exampleTitle = (title: string, lang: UILang) => (lang === 'zh' ? (EXAMPLE_ZH[title] ?? title) : title)

export function translateError(msg: string, lang: UILang): string {
  if (lang === 'en') return msg

  if (msg === 'X Layer RPC did not answer. Wait a few seconds and try again') return 'X Layer RPC 无响应，请稍等几秒后重试。'
  if (msg === 'Enter a processor number (like 12) or its 0x circuits address') return '请输入处理器编号（如 12）或其 0x 电路合约地址。'
  if (msg === 'Circuit id must be a whole number') return '电路 ID 必须是非负整数。'
  if (msg === 'Decoded netlist disagrees with circuitInfo') return '解码后的网表与链上 circuitInfo 不一致。'
  if (msg === 'The Solidity compiler could not start in this browser') return '当前浏览器无法启动 Solidity 编译器。'
  if (msg === 'Pin profile is not valid JSON') return '引脚配置文件不是有效的 JSON。'
  if (msg === 'Pin profile must be a JSON object') return '引脚配置必须是 JSON 对象。'
  if (msg === 'Pin profile: processor must be a 0x address') return '引脚配置错误：processor 必须是 0x 地址。'
  if (msg === 'Pin profile: circuitId must be a whole number') return '引脚配置错误：circuitId 必须是非负整数。'
  if (msg === 'Pin profile is for another chain. Pinout supports X Layer (196)') return '该引脚配置属于其他链。Pinout 仅支持 X Layer (196)。'
  if (msg === 'Name at least one output') return '至少需要命名一个输出引脚。'

  let m: RegExpMatchArray | null
  if ((m = msg.match(/^Processor (\S+) does not exist\. X Layer has processors 0 to (\d+)$/)))
    return `处理器 ${m[1]} 不存在。X Layer 当前处理器编号范围为 0 到 ${m[2]}。`
  if ((m = msg.match(/^Circuit #(\d+) was not found on processor (\S+)$/)))
    return `在处理器 ${m[2]} 上未找到电路 #${m[1]}。`
  if ((m = msg.match(/^Circuit #(\d+) was not found$/)))
    return `未找到电路 #${m[1]}。`
  if ((m = msg.match(/^Circuit #(\d+) could not be evaluated on chain$/)))
    return `无法在链上求值电路 #${m[1]}。`
  if ((m = msg.match(/^Circuit has ([\d,]+) gates; Pinout reads up to ([\d,]+)$/)))
    return `该电路包含 ${m[1]} 个门；Pinout 最多支持读取 ${m[2]} 个门。`
  if ((m = msg.match(/^REF nesting deeper than (\d+)$/)))
    return `REF 嵌套深度超过上限（${m[1]}）。`
  if ((m = msg.match(/^Pinout supports up to (\d+) (inputs|outputs|state bits); this circuit has (\d+)$/))) {
    const kind = { inputs: '个输入位', outputs: '个输出位', 'state bits': '个状态位' }[m[2]!]
    return `Pinout 最多支持 ${m[1]} ${kind}；该电路有 ${m[3]} 个。`
  }
  if ((m = msg.match(/^Compiled mode is limited to (\d+) gates and this circuit has (\d+)\. Live mode still works\.$/)))
    return `编译模式上限为 ${m[1]} 个门，该电路有 ${m[2]} 个门。实时模式仍可正常使用。`
  if ((m = msg.match(/^Pin profile: (\w+) must be a list$/)))
    return `引脚配置错误：${m[1]} 必须是数组。`
  if ((m = msg.match(/^Pin profile: type "([^"]*)" is not supported \(use boolean or uint\)$/)))
    return `引脚配置错误：不支持类型 "${m[1]}"（请使用 boolean 或 uint）。`

  // validateProfile messages
  if ((m = msg.match(/^(Library name|Unnamed pin|[^:]+): (.+)$/))) {
    const who = m[1] === 'Library name' ? '库名称' : m[1] === 'Unnamed pin' ? '未命名引脚' : m[1]!
    const body = m[2]!
    if (body === 'use letters, numbers and underscores, starting with a letter (40 characters at most)')
      return `${who}：请使用字母、数字和下划线，以字母或下划线开头（最多 40 个字符）`
    if (body === 'is a reserved Solidity word') return `${who}：属于 Solidity 保留关键字`
    if (body === 'name is used twice') return `${who}：名称重复`
    if (body === 'bit range is not valid') return `${who}：位范围无效`
    if (body === 'a boolean is exactly 1 bit wide') return `${who}：布尔类型宽度必须为 1 位`
    let b: RegExpMatchArray | null
    if ((b = body.match(/^is wider than (\d+) bits$/))) return `${who}：位宽不能超过 ${b[1]} 位`
    if ((b = body.match(/^goes past the last bit \((\d+)\)$/))) return `${who}：超出了最后一位（${b[1]}）`
    if ((b = body.match(/^overlaps (\S+) at bit (\d+)$/))) return `${who}：在第 ${b[2]} 位与 ${b[1]} 重叠`
  }

  return msg
}

export function translateStage(stage: string, lang: UILang): string {
  if (lang === 'en') return stage
  if (stage === 'Measuring…') return '正在测量 Gas…'
  if (stage === 'Compiling your library…') return '正在编译你的库…'
  if (stage === 'Running both modes on X Layer state…') return '正在 X Layer 状态上运行两种模式…'
  return stage
}

export function formatTryError(err: PinInputError, lang: UILang): string {
  if (lang === 'zh') {
    if (err.code === 'empty') return '请输入一个整数。'
    if (err.code === 'negative') return '不能为负数，请输入 0 或正整数。'
    if (err.code === 'not_integer') return '请输入十进制整数（不支持小数、字母或十六进制）。'
    return `超出 ${err.bitWidth} 位范围（最大 ${err.max?.toString()}）。`
  }
  if (err.code === 'empty') return 'Enter a whole number.'
  if (err.code === 'negative') return 'Must be 0 or greater.'
  if (err.code === 'not_integer') return 'Enter a whole decimal integer (no decimals, letters, or hex).'
  return `Too large for ${err.bitWidth} bits (max ${err.max?.toString()}).`
}

export const APP_TEXT = {
  en: {
    progressAria: 'Progress',
    steps: ['Load', 'Name pins', 'Generate', 'Gas'] as const,
    stepDoneSr: ' (done)',
    loadTitle: 'Load',
    processorLabel: 'Processor number or address',
    circuitIdLabel: 'Circuit id',
    readingBtn: 'Reading X Layer…',
    loadBtn: 'Load circuit',
    importBtn: 'Import pins.json',
    loadErrorHint: 'Check both numbers, or open an example.',
    examplesLabel: 'Examples',
    readingStatus: 'Reading the circuit from X Layer…',
    namePinsTitle: 'Name pins',
    circuitSide: (id: bigint, parts: string) => `Circuit #${id}, ${parts}`,
    libraryName: 'Library name',
    memoryLabel: 'Memory',
    nextBeat: 'Next beat',
    reset: 'Reset',
    inputsHeading: 'Inputs',
    outputsHeading: 'Outputs',
    inputSide: 'Input',
    outputSide: 'Output',
    bitsHead: 'Bits',
    nameHead: 'Name',
    typeHead: 'Type',
    widthHead: 'Width',
    tryHead: 'Try',
    answerHead: 'Answer',
    moveAria: (name: string) => `Move ${name}. Press the up or down arrow key`,
    pinNameAria: (label: string) => `${label} name`,
    pinTypeAria: (label: string) => `${label} type`,
    pinWidthAria: (label: string) => `${label} width in bits`,
    answerAria: (name: string) => `${name} answer`,
    tryAria: (name: string) => `Try ${name}`,
    removeAria: (name: string) => `Remove ${name}`,
    noInputsNote: 'This circuit has no inputs. It runs on its own memory.',
    gapSingle: (bit: number) => `Bit ${bit} has no name.`,
    gapRange: (a: number, b: number) => `Bits ${a}–${b} have no name.`,
    addPin: 'Add a pin',
    // Try it panel
    tryTitle: 'Try it',
    trySideComb: 'Combinational',
    trySideStateful: (latches: number) => `Stateful · ${latches} ${latches === 1 ? 'latch' : 'latches'}`,
    tryFixPins: 'Fix the marked pins to try the circuit.',
    tryNoInputs: 'This circuit has no inputs. Click Step to run a beat.',
    tryNoNamedInputs: 'No named inputs yet. Unnamed input bits are sent as 0.',
    tryInputsLabel: 'Inputs',
    tryOutputsLabel: 'Outputs',
    tryStateLabel: 'Current state',
    tryStateWord: 'state',
    tryBeatCount: (n: number) => `Beat ${n}`,
    tryBeforeStep: 'Click Step to run the first beat.',
    tryRun: 'Run',
    tryStep: 'Step',
    tryReset: 'Reset',
    tryShowBytes: 'Show raw bytes',
    tryRawIn: 'Packed inputs',
    tryRawOut: 'Packed outputs',
    tryRawState: 'Next state bytes',
    tryVerify: 'Verify on X Layer',
    tryVerifying: 'Verifying on X Layer…',
    tryMatch: 'Matches the live circuit',
    tryMismatch: 'Differs from the live circuit',
    tryReturned: 'On-chain bytes',
    // Generate panel
    generateTitle: 'Generate',
    tabs: ['Library', 'TypeScript', 'JavaScript', 'Test', 'Pins', 'Read me'] as const,
    filesAria: 'Generated files',
    saved: (name: string) => `Saved ${name}`,
    copy: 'Copy',
    download: 'Download',
    fixPinsCode: 'Fix the marked pins to see the code.',
    runFoundry: 'Add the first three Solidity/profile files to your Foundry project, then run',
    runJsNote: 'Zero extra packages. Runs in browsers and Node 18+ using standard fetch against X Layer.',
    jsDocsLink: 'JavaScript guide',
    shareCopyBtn: 'Share link',
    shareOpenLink: 'Open share page',
    shareIgnoredNote: 'The pin names in this link did not match this circuit, so default names are shown.',
    rightsNote: "Compiled mode copies this circuit's logic. If someone else designed it, check that you may reuse it.",
    // Gas panel
    gasTitle: 'Gas',
    gasLive: 'Live',
    gasCompiled: 'Compiled',
    gasUnit: 'gas',
    gasSummary: (ratio: number, matches: number, samples: number) =>
      `Compiled mode uses ${ratio}× less gas. The two modes agreed on ${matches} of ${samples} sampled calls.`,
    measureAgain: 'Measure again',
    measureOnXLayer: 'Measure gas on X Layer',
    downloadsCompiler: 'Downloads the Solidity compiler (8 MB).',
  },
  zh: {
    progressAria: '进度',
    steps: ['加载电路', '命名引脚', '生成代码', '测量 Gas'] as const,
    stepDoneSr: '（已完成）',
    loadTitle: '加载电路',
    processorLabel: '处理器编号或合约地址',
    circuitIdLabel: '电路 ID',
    readingBtn: '正在读取 X Layer…',
    loadBtn: '加载电路',
    importBtn: '导入 pins.json',
    loadErrorHint: '请检查两个参数是否正确，或先打开一个内置示例。',
    examplesLabel: '示例',
    readingStatus: '正在从 X Layer 读取电路…',
    namePinsTitle: '命名引脚',
    circuitSide: (id: bigint, parts: string) => `电路 #${id}，${parts}`,
    libraryName: '库名称',
    memoryLabel: '状态记忆',
    nextBeat: '下一拍',
    reset: '重置',
    inputsHeading: '输入',
    outputsHeading: '输出',
    inputSide: '输入',
    outputSide: '输出',
    bitsHead: '位段',
    nameHead: '名称',
    typeHead: '类型',
    widthHead: '位宽',
    tryHead: '试值',
    answerHead: '结果',
    moveAria: (name: string) => `移动 ${name}，按上下方向键调整顺序`,
    pinNameAria: (label: string) => `${label}名称`,
    pinTypeAria: (label: string) => `${label}类型`,
    pinWidthAria: (label: string) => `${label}位宽`,
    answerAria: (name: string) => `${name} 结果`,
    tryAria: (name: string) => `测试 ${name}`,
    removeAria: (name: string) => `删除 ${name}`,
    noInputsNote: '该电路没有输入引脚，依靠自身锁存器状态运行。',
    gapSingle: (bit: number) => `第 ${bit} 位尚未命名。`,
    gapRange: (a: number, b: number) => `第 ${a}–${b} 位尚未命名。`,
    addPin: '添加引脚',
    // Try it panel
    tryTitle: '试一试',
    trySideComb: '组合电路',
    trySideStateful: (latches: number) => `时序电路 · ${latches} 个锁存器`,
    tryFixPins: '请先修复标出的引脚，再试运行该电路。',
    tryNoInputs: '该电路没有输入引脚，点击「单步执行」推进一拍。',
    tryNoNamedInputs: '尚未命名输入引脚，未命名的输入位将按 0 发送。',
    tryInputsLabel: '输入',
    tryOutputsLabel: '输出',
    tryStateLabel: '当前状态',
    tryStateWord: '状态字',
    tryBeatCount: (n: number) => `第 ${n} 拍`,
    tryBeforeStep: '点击「单步执行」运行第一拍。',
    tryRun: '运行',
    tryStep: '单步执行',
    tryReset: '重置',
    tryShowBytes: '显示原始字节',
    tryRawIn: '打包输入字节',
    tryRawOut: '打包输出字节',
    tryRawState: '下一拍状态字节',
    tryVerify: '在 X Layer 上验证',
    tryVerifying: '正在 X Layer 上验证…',
    tryMatch: '与链上实时电路一致',
    tryMismatch: '与链上实时电路不一致',
    tryReturned: '链上返回字节',
    // Generate panel
    generateTitle: '生成代码',
    tabs: ['Solidity 库', 'TypeScript', 'JavaScript', 'Foundry 测试', '引脚配置', '使用说明'] as const,
    filesAria: '生成的文件',
    saved: (name: string) => `已保存 ${name}`,
    copy: '复制',
    download: '下载',
    fixPinsCode: '请先修复标出的引脚以查看生成的代码。',
    runFoundry: '将 Solidity 库、测试与引脚文件加入你的 Foundry 项目，然后运行',
    runJsNote: '零外部依赖，使用标准 fetch 直接在浏览器和 Node 18+ 中调用 X Layer。',
    jsDocsLink: 'JavaScript 指南',
    shareCopyBtn: '复制分享链接',
    shareOpenLink: '打开分享页',
    shareIgnoredNote: '链接中的引脚名称与该电路不匹配，已改为显示默认名称。',
    rightsNote: '编译模式会复制该电路的逻辑。如果电路由他人设计，请确认你有权复用。',
    // Gas panel
    gasTitle: 'Gas 对比',
    gasLive: '实时模式',
    gasCompiled: '编译模式',
    gasUnit: 'gas',
    gasSummary: (ratio: number, matches: number, samples: number) =>
      `编译模式节省约 ${ratio}× Gas。两种模式在 ${samples} 次抽样调用中有 ${matches} 次结果完全一致。`,
    measureAgain: '重新测量',
    measureOnXLayer: '在 X Layer 上测量 Gas',
    downloadsCompiler: '需下载 Solidity 编译器（8 MB）。',
  },
} as const
