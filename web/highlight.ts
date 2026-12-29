// A small tokenizer for the languages Pinout shows. Used at build time for pages and at run time in the generator.
export type Lang = 'sol' | 'ts' | 'js' | 'json' | 'sh' | 'md'

const SOL = {
  kw: /^(?:pragma|solidity|import|from|using|for|library|interface|contract|struct|modifier|error|event|function|returns?|if|else|revert|require|new|is|emit|public|external|internal|private|view|pure|constant|memory|calldata|storage|virtual|override|assembly|unchecked|true|false|it)$/,
  ty: /^(?:bool|string|address|bytes\d*|u?int\d*|[A-Z]\w*)$/,
}
const JS = {
  kw: /^(?:export|import|from|const|let|var|function|async|await|return|if|else|for|of|in|try|catch|throw|new|class|extends|interface|type|as|readonly|typeof|true|false|null|undefined|this|super)$/,
  ty: /^(?:bigint|number|string|boolean|void|unknown|Promise|RangeError|Error|BigInt|Number|Math|JSON|[A-Z]\w*)$/,
}
const RULES: Record<Lang, RegExp> = {
  sol: /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|((?:hex)?"(?:[^"\\\n]|\\.)*")|(\b(?:0x[\da-fA-F]+|\d[\d_]*)\b)|([A-Za-z_]\w*)/g,
  ts: /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)|(\b(?:0x[\da-fA-F]+n?|\d[\d_]*n?)\b)|([A-Za-z_]\w*)/g,
  js: /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)|(\b(?:0x[\da-fA-F]+n?|\d[\d_]*n?)\b)|([A-Za-z_]\w*)/g,
  json: /(\/\/[^\n]*)|("(?:[^"\\\n]|\\.)*")|(-?\b\d+\b)|([A-Za-z_]\w*)/g,
  sh: /(#[^\n]*)|("[^"\n]*"|'[^'\n]*')|(\s--?[a-z][\w-]*)|(\[PASS\]|^\$?[ \t]*(?:npx|forge|node|git|npm)\b)/gm,
  md: /(^#[^\n]*)|(`[^`\n]+`)|(^\d+\.)|($^)/gm,
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Returns HTML. Everything from `code` is escaped. */
export function highlight(code: string, lang: Lang): string {
  let out = ''
  let last = 0
  for (const m of code.matchAll(RULES[lang])) {
    const [text, comment, string, number, word] = m
    let cls = comment ? 'c' : string ? 's' : number ? 'n' : ''
    if (word) {
      if (lang === 'sol') cls = SOL.kw.test(word) ? 'k' : SOL.ty.test(word) ? 't' : code[m.index + text.length] === '(' ? 'f' : ''
      else if (lang === 'ts' || lang === 'js') cls = JS.kw.test(word) ? 'k' : JS.ty.test(word) ? 't' : code[m.index + text.length] === '(' ? 'f' : ''
      else cls = 'k'
    }
    if (lang === 'json' && string && /^\s*:/.test(code.slice(m.index + text.length, m.index + text.length + 4))) cls = 'f'
    out += esc(code.slice(last, m.index)) + (cls ? `<span class="${cls}">${esc(text)}</span>` : esc(text))
    last = m.index + text.length
  }
  return out + esc(code.slice(last))
}
