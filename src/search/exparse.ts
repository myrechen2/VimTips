// 命令行解析：:[范围]命令[!] [参数]；以及 / ? 搜索。
// 无法识别的部分输出 kind: 'unknown' 的 Chip，不猜测含义。
import type { ExCommand, Grammar } from '../content/types';
import { fill } from '../lib/format';
import { parseKeys, registerLabel } from './keyparse';
import type { Chip, ParseUnit } from './types';

const phrase = (g: Grammar, key: string, values: Record<string, string | number | undefined> = {}) =>
  fill(g.phrases[key] ?? '', values);

/**
 * 按 Vim 的最短缩写规则找命令：输入必须是完整名的前缀，且不短于最短缩写。
 * 如 s → substitute，vs → vsplit。
 */
export function findExCommand(grammar: Grammar, typed: string): ExCommand | undefined {
  return grammar.ex.find((c) => c.name.startsWith(typed) && typed.startsWith(c.abbr));
}

/** :set 的选项：完整名或缩写 */
export function findOption(grammar: Grammar, typed: string): ExCommand | undefined {
  return grammar.options.find((o) => o.name === typed || o.abbr === typed);
}

// ---------------------------------------------------------------------------
// 范围
// ---------------------------------------------------------------------------

interface Address {
  text: string;
  label: string;
  end: number;
}

/** 解析一个行号地址：n . $ 'x '< '> /pat/ ?pat?，后面可以跟 +n -n */
export function parseAddress(g: Grammar, s: string, pos: number): Address | undefined {
  let p = pos;
  let base: string | undefined;
  const c = s[p];
  if (c !== undefined && /[0-9]/.test(c)) {
    const m = /^\d+/.exec(s.slice(p))![0];
    base = phrase(g, 'rangeLine', { n: Number(m) });
    p += m.length;
  } else if (c === '.') {
    base = phrase(g, 'rangeCurrent');
    p++;
  } else if (c === '$') {
    base = phrase(g, 'rangeLast');
    p++;
  } else if (c === "'") {
    const mark = s[p + 1];
    if (mark === undefined || !/[a-zA-Z0-9<>'`[\].^"]/.test(mark)) return undefined;
    base = mark === '<' ? phrase(g, 'rangeVisualStart') : mark === '>' ? phrase(g, 'rangeVisualEnd') : phrase(g, 'rangeMark', { mark });
    p += 2;
  } else if (c === '/' || c === '?') {
    const end = findDelim(s, p + 1, c);
    const pattern = s.slice(p + 1, end < 0 ? s.length : end);
    base = phrase(g, c === '/' ? 'rangePattern' : 'rangePatternUp', { pattern });
    p = end < 0 ? s.length : end + 1;
  }
  let offset = 0;
  let hasOffset = false;
  while (s[p] === '+' || s[p] === '-') {
    const sign = s[p] === '+' ? 1 : -1;
    p++;
    const m = /^\d+/.exec(s.slice(p))?.[0];
    offset += sign * (m ? Number(m) : 1);
    if (m) p += m.length;
    hasOffset = true;
  }
  if (base === undefined && !hasOffset) return undefined;
  let label = base ?? phrase(g, 'rangeCurrent');
  if (hasOffset && offset !== 0) {
    const n = Math.abs(offset);
    label = base
      ? phrase(g, offset > 0 ? 'rangeOffset' : 'rangeOffsetUp', { base, n })
      : phrase(g, offset > 0 ? 'rangeNext' : 'rangePrev', { n });
  }
  return { text: s.slice(pos, p), label, end: p };
}

interface Range {
  text: string;
  label: string;
  end: number;
}

/** 解析范围：% 、单个地址、地址,地址（或 ;） */
export function parseRange(g: Grammar, s: string): Range | undefined {
  if (s[0] === '%') return { text: '%', label: phrase(g, 'rangeAll'), end: 1 };
  const a = parseAddress(g, s, 0);
  const sep = a ? a.end : 0;
  if (s[sep] !== ',' && s[sep] !== ';') return a ? { text: a.text, label: a.label, end: a.end } : undefined;
  const first = a ?? { text: '', label: phrase(g, 'rangeCurrent'), end: 0 };
  const b = parseAddress(g, s, sep + 1);
  const second = b ?? { text: '', label: phrase(g, 'rangeCurrent'), end: sep + 1 };
  const text = s.slice(0, second.end);
  if (first.text === "'<" && second.text === "'>") return { text, label: phrase(g, 'rangeVisual'), end: second.end };
  return { text, label: phrase(g, 'rangeFromTo', { a: first.label, b: second.label }), end: second.end };
}

/** 从 from 开始找没有被 \ 转义的分隔符，找不到返回 -1 */
function findDelim(s: string, from: number, delim: string): number {
  for (let i = from; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === delim) return i;
  }
  return -1;
}

/** 按分隔符切分 /pattern/replacement/flags，最多切成 parts 段 */
function splitDelim(s: string, delim: string, parts: number): string[] {
  const out: string[] = [];
  let from = 0;
  while (out.length < parts - 1) {
    const i = findDelim(s, from, delim);
    if (i < 0) break;
    out.push(s.slice(from, i));
    from = i + 1;
  }
  out.push(s.slice(from));
  return out;
}

// ---------------------------------------------------------------------------
// 搜索模式（正则）
// ---------------------------------------------------------------------------

/** 把搜索模式拆成小块：普通文字、grammar.regex 里的写法；不认识的 \x 标成未识别 */
export function parsePattern(g: Grammar, pattern: string): Chip[] {
  const chips: Chip[] = [];
  const regex = new Map(g.regex.map((r) => [r.key, r]));
  let lit = '';
  const flush = () => {
    if (lit) chips.push({ text: lit, label: phrase(g, 'literal'), kind: 'pattern' });
    lit = '';
  };
  const push = (text: string, key: string, values: Record<string, string> = {}, field = 'name') => {
    flush();
    const r = regex.get(key);
    chips.push(r ? { text, label: fill(r.text[field] ?? r.text.name ?? '', values), kind: 'pattern' } : { text, label: '', kind: 'unknown' });
  };
  for (let i = 0; i < pattern.length; ) {
    const c = pattern[i];
    if (c === '\\') {
      const three = pattern.slice(i, i + 3);
      const two = pattern.slice(i, i + 2);
      if (two === '\\v' || two === '\\V') {
        push(two, two);
        if (two === '\\v' && i + 2 < pattern.length) {
          chips.push({ text: pattern.slice(i + 2), label: phrase(g, 'veryMagicRest'), kind: 'pattern' });
          return chips;
        }
        i += 2;
      } else if (regex.has(three)) {
        push(three, three);
        i += 3;
      } else if (two === '\\{') {
        const end = pattern.indexOf('}', i + 2);
        if (end < 0) {
          push(pattern.slice(i), '');
          return chips;
        }
        push(pattern.slice(i, end + 1), two, { count: pattern.slice(i + 2, end) });
        i = end + 1;
      } else if (regex.has(two)) {
        push(two, two);
        i += 2;
      } else if (i + 1 < pattern.length && !/[a-zA-Z0-9]/.test(pattern[i + 1])) {
        // \/ \. \* \\ 等：转义后的普通字符
        lit += pattern[i + 1];
        i += 2;
      } else {
        push(two, '');
        i += 2;
      }
    } else if (c === '[') {
      let j = i + 1;
      if (pattern[j] === '^') j++;
      if (pattern[j] === ']') j++;
      while (j < pattern.length && pattern[j] !== ']') j += pattern[j] === '\\' ? 2 : 1;
      if (j >= pattern.length) {
        lit += c;
        i++;
      } else {
        const negated = pattern[i + 1] === '^';
        const chars = pattern.slice(i + (negated ? 2 : 1), j);
        push(pattern.slice(i, j + 1), '[]', { chars }, negated ? 'negated' : 'name');
        i = j + 1;
      }
    } else if ((c === '^' && i === 0) || (c === '$' && i === pattern.length - 1) || c === '.' || c === '~' || (c === '*' && i > 0)) {
      push(c, c);
      i++;
    } else {
      lit += c;
      i++;
    }
  }
  flush();
  return chips;
}

/**
 * 解析 /pattern 或 ?pattern：说明方向、n / N 的用法和模式里常用的正则写法。
 */
export function parseSearch(grammar: Grammar, input: string): ParseUnit {
  const g = grammar;
  const dir = input[0];
  const forward = dir === '/';
  let pattern = input.slice(1).replace(/<CR>$/, '');
  // /pattern/offset：去掉结尾的分隔符；偏移量不解释
  const end = findDelim(pattern, 0, dir);
  let offset = '';
  if (end >= 0) {
    offset = pattern.slice(end + 1);
    pattern = pattern.slice(0, end);
  }
  const tpl = g.phrases[forward ? 'searchForward' : 'searchBackward'] ?? '';
  const chips: Chip[] = [{ text: dir, label: tpl.replace('{pattern}', '').trim(), kind: 'command' }];
  if (pattern) chips.push(...parsePattern(g, pattern));
  else chips.push({ text: '', label: phrase(g, 'lastPattern'), kind: 'pattern' });
  if (offset) chips.push({ text: dir + offset, label: '', kind: 'unknown' });
  const ok = chips.every((c) => c.kind !== 'unknown');
  const shown = pattern || phrase(g, 'lastPattern');
  return {
    kind: 'search',
    chips,
    sentence: ok ? phrase(g, 'withHint', { text: fill(tpl, { pattern: shown }), hint: phrase(g, 'searchNext') }) : '',
    ok,
  };
}

// ---------------------------------------------------------------------------
// 命令行
// ---------------------------------------------------------------------------

export interface ExOptions {
  /** 从可视模式按 : 进入（Vim 会自动填上 '<,'>） */
  visual?: boolean;
}

interface Ctx {
  g: Grammar;
  cmd: ExCommand;
  chips: Chip[];
  /** 范围的说明（没写范围时是默认范围） */
  range: string;
  explicitRange: boolean;
  bang: boolean;
}

/** 选句子模板并填值。写了范围但模板里没有 {range} 时，在前面加上范围 */
function exSentence(c: Ctx, f: { arg?: string; shell?: boolean; values?: Record<string, string | undefined> }): string {
  const t = c.cmd.text;
  let key = 'sentence';
  let bangUsed = false;
  if (f.shell && t.sentenceShell) key = 'sentenceShell';
  else if (f.shell && c.explicitRange && t.sentenceRange) key = 'sentenceRange';
  else if (f.shell && t.sentence?.includes('{arg}')) key = 'sentence';
  else if (c.bang && t.sentenceBang) {
    key = 'sentenceBang';
    bangUsed = true;
  } else if (f.arg && t.sentenceArg) key = 'sentenceArg';
  const tpl = t[key] ?? t.name ?? c.cmd.name;
  let s = fill(tpl, { range: c.range, arg: f.arg, ...f.values });
  if (c.explicitRange && !tpl.includes('{range}')) s = phrase(c.g, 'exWithRange', { range: c.range, text: s });
  if (c.bang && !bangUsed) s = phrase(c.g, 'bang', { text: s });
  return s;
}

function unit(chips: Chip[], sentence: string): ParseUnit {
  const ok = chips.every((c) => c.kind !== 'unknown');
  return { kind: 'ex', chips, sentence: ok ? sentence : '', ok };
}

/**
 * 解析 :[范围]命令[!] [参数]。
 * - 范围：% n n,m . $ 'x '<,'> /pat/ .,+3
 * - :s 和 :g 额外解析分隔符、模式、替换内容和标志位（g c i I n e &）
 * - :set 解析选项名（nu paste hls ic …），含 no / inv 前缀、! ? & 和 =值
 * - 无法识别的部分输出 kind: 'unknown' 的 Chip，不猜测含义
 */
export function parseEx(grammar: Grammar, input: string, opts: ExOptions = {}): ParseUnit {
  const g = grammar;
  const body = input.replace(/^:+/, '').replace(/^\s+/, '');
  const chips: Chip[] = [];
  const prefix = () => (chips.length ? '' : ':');

  const r = parseRange(g, body);
  if (r) chips.push({ text: `:${r.text}`, label: r.label, kind: 'range' });
  let rest = body.slice(r?.end ?? 0).replace(/^\s+/, '');

  // 只有范围：跳到那一行
  if (!rest) {
    if (r) return unit(chips, phrase(g, 'jumpToLine', { range: r.label }));
    const label = phrase(g, 'enterCmdline');
    return unit([{ text: ':', label, kind: 'command' }], label);
  }

  // 命令名：字母，或 & ! < > 这几个符号
  let name = /^[a-zA-Z]+/.exec(rest)?.[0] ?? '';
  if (!name && /^[&!<>]/.test(rest)) name = rest[0];
  const cmd = name ? findExCommand(g, name) : undefined;
  if (!cmd) {
    chips.push({ text: prefix() + rest, label: '', kind: 'unknown' });
    return unit(chips, '');
  }
  rest = rest.slice(name.length);

  // !：命令支持时表示强制；:w !cmd、:r !cmd 中间有空格时是外部命令
  let bang = false;
  if (rest[0] === '!' && cmd.bang) {
    bang = true;
    rest = rest.slice(1);
  }
  chips.push({ text: prefix() + name + (bang ? '!' : ''), label: cmd.text.name ?? cmd.name, kind: 'command' });
  const arg = cmd.arg === 'sub' || cmd.arg === 'global' ? rest : rest.replace(/^\s+/, '');

  const defaultRange = opts.visual && cmd.range ? phrase(g, 'rangeVisual') : cmd.range === 'all' ? phrase(g, 'rangeAll') : phrase(g, 'rangeCurrent');
  const c: Ctx = { g, cmd, chips, range: r?.label ?? defaultRange, explicitRange: !!r, bang };

  switch (cmd.arg) {
    case 'sub':
      return parseSubstitute(c, arg);
    case 'global':
      return parseGlobal(c, arg);
    case 'regcount':
      return parseRegCount(c, arg);
    case 'address':
      return parseDest(c, arg);
    case 'keys':
      return parseNormalArg(c, arg);
    case 'register': {
      if (arg && !/^[a-zA-Z0-9"\-*+_.:%#/=]$/.test(arg)) {
        chips.push({ text: arg, label: '', kind: 'unknown' });
        return unit(chips, '');
      }
      const register = registerLabel(g, arg || '"');
      if (arg) chips.push({ text: arg, label: register, kind: 'register' });
      return unit(chips, exSentence(c, { values: { register } }));
    }
    case 'shell':
      return parseShell(c, arg);
    case 'file':
      return parseFileArg(c, arg);
    case 'number': {
      if (!arg) return unit(chips, exSentence(c, {}));
      const label = /^\d+$/.test(arg) ? phrase(g, 'bufferNumber', { n: arg }) : phrase(g, 'fileName', { file: arg });
      chips.push({ text: arg, label, kind: 'arg' });
      return unit(chips, exSentence(c, { arg }));
    }
    case 'options':
      return parseSetArgs(c, arg);
    case 'text': {
      if (arg) chips.push({ text: arg, label: phrase(g, 'argument'), kind: 'arg' });
      return unit(chips, exSentence(c, { arg: arg || undefined }));
    }
    default: {
      if (arg) chips.push({ text: arg, label: '', kind: 'unknown' });
      return unit(chips, exSentence(c, {}));
    }
  }
}

function flagChips(c: Ctx, flags: string): { shorts: string[] } {
  const shorts: string[] = [];
  for (const f of flags) {
    const item = c.g.flags.find((x) => x.key === f);
    if (!item) {
      c.chips.push({ text: f, label: '', kind: 'unknown' });
      continue;
    }
    c.chips.push({ text: f, label: item.text.name ?? '', kind: 'flag' });
    shorts.push(item.text.short ?? item.text.name ?? f);
  }
  return { shorts };
}

function withFlags(c: Ctx, sentence: string, shorts: string[]): string {
  return shorts.length ? phrase(c.g, 'withFlags', { text: sentence, flags: shorts.join(c.g.phrases.flagsJoin ?? ', ') }) : sentence;
}

/** 标志位后面可以跟一个次数：从范围的最后一行开始的 n 行 */
function applyCount(c: Ctx, count: string) {
  if (!count) return;
  c.range = phrase(c.g, 'rangeCount', { base: c.explicitRange ? c.range : phrase(c.g, 'rangeCurrent'), n: count });
  c.chips.push({ text: count, label: c.range, kind: 'count' });
}

/** :s/pattern/replacement/flags count，以及 :& */
function parseSubstitute(c: Ctx, arg: string): ParseUnit {
  const { g, chips } = c;
  const tail = (s: string) => /^\s*([&cegiInp#lr]*)\s*(\d*)\s*$/.exec(s);
  if (c.cmd.name === '&' || !arg || /^[\s&a-zA-Z\d]/.test(arg)) {
    // :& 或 :s 不带模式：重复上一次替换
    const m = tail(arg);
    if (!m) {
      chips.push({ text: arg, label: '', kind: 'unknown' });
      return unit(chips, '');
    }
    const { shorts } = flagChips(c, m[1]);
    applyCount(c, m[2]);
    const t = c.cmd.text;
    return unit(chips, withFlags(c, fill(t.sentenceRepeat ?? t.sentence ?? '', { range: c.range }), shorts));
  }
  const delim = arg[0];
  if (/[a-zA-Z0-9\\"|]/.test(delim)) {
    chips.push({ text: arg, label: '', kind: 'unknown' });
    return unit(chips, '');
  }
  const [pattern, replacement = '', rest = ''] = splitDelim(arg.slice(1), delim, 3);
  if (pattern) chips.push(...patternChips(g, pattern));
  else chips.push({ text: '', label: phrase(g, 'lastPattern'), kind: 'pattern' });
  chips.push(
    replacement
      ? { text: replacement, label: phrase(g, 'replaceWith', { text: replacement }), kind: 'arg' }
      : { text: '', label: phrase(g, 'replaceEmpty'), kind: 'arg' },
  );
  const m = tail(rest);
  if (!m) {
    chips.push({ text: rest, label: '', kind: 'unknown' });
    return unit(chips, '');
  }
  const { shorts } = flagChips(c, m[1]);
  applyCount(c, m[2]);
  const t = c.cmd.text;
  const shownPattern = pattern || phrase(g, 'lastPattern');
  const tpl = replacement ? t.sentence : (t.sentenceEmpty ?? t.sentence);
  return unit(chips, withFlags(c, fill(tpl ?? '', { range: c.range, pattern: shownPattern, replacement }), shorts));
}

/** 模式只有普通文字时合成一个「查找 xxx」小块，否则逐项解释 */
function patternChips(g: Grammar, pattern: string): Chip[] {
  const parts = parsePattern(g, pattern);
  if (parts.length === 1 && parts[0].label === phrase(g, 'literal')) {
    return [{ text: pattern, label: phrase(g, 'findPattern', { pattern }), kind: 'pattern' }];
  }
  return parts;
}

/** :g/pattern/cmd 和 :v/pattern/cmd */
function parseGlobal(c: Ctx, arg: string): ParseUnit {
  const { g, chips } = c;
  const delim = arg[0];
  if (!delim || /[a-zA-Z0-9\\"| ]/.test(delim)) {
    chips.push({ text: arg || '', label: arg ? '' : phrase(g, 'missingArg'), kind: 'unknown' });
    return unit(chips, '');
  }
  const [pattern, sub = ''] = splitDelim(arg.slice(1), delim, 2);
  chips.push(...patternChips(g, pattern));
  let cmdText: string;
  if (!sub.trim()) {
    cmdText = phrase(g, 'globalDefault');
  } else {
    const inner = parseEx(g, `:${sub}`);
    // 子命令的第一个小块去掉冒号
    const innerChips = inner.chips.map((ch, i) => (i === 0 ? { ...ch, text: ch.text.replace(/^:/, '') } : ch));
    chips.push(...innerChips);
    cmdText = inner.sentence;
  }
  return unit(chips, exSentence(c, { values: { pattern: pattern || phrase(g, 'lastPattern'), cmd: cmdText } }));
}

/** :d 和 :y 的 [寄存器] [次数] */
function parseRegCount(c: Ctx, arg: string): ParseUnit {
  const { g, chips } = c;
  const m = /^([a-zA-Z"\-*+_.:%#/=])?\s*(\d+)?\s*$/.exec(arg);
  if (!m) {
    chips.push({ text: arg, label: '', kind: 'unknown' });
    return unit(chips, '');
  }
  const [, reg, count] = m;
  if (reg) chips.push({ text: reg, label: registerLabel(g, reg), kind: 'register' });
  if (count) applyCount(c, count);
  let s = exSentence(c, {});
  if (reg) s = phrase(g, 'withRegister', { text: s, register: registerLabel(g, reg) });
  return unit(chips, s);
}

/** :copy / :t / :move 的目标行 */
function parseDest(c: Ctx, arg: string): ParseUnit {
  const { g, chips } = c;
  if (!arg) {
    chips.push({ text: '', label: phrase(g, 'missingArg'), kind: 'unknown' });
    return unit(chips, '');
  }
  const a = arg === '0' ? { text: '0', label: phrase(g, 'rangeTop'), end: 1 } : parseAddress(g, arg, 0);
  if (!a || a.end !== arg.length) {
    chips.push({ text: arg, label: '', kind: 'unknown' });
    return unit(chips, '');
  }
  chips.push({ text: a.text, label: a.label, kind: 'range' });
  return unit(chips, exSentence(c, { values: { dest: a.label } }));
}

/** :normal 后面的普通模式按键 */
function parseNormalArg(c: Ctx, arg: string): ParseUnit {
  const { g, chips } = c;
  if (!arg) {
    chips.push({ text: '', label: phrase(g, 'missingArg'), kind: 'unknown' });
    return unit(chips, '');
  }
  const p = parseKeys(g, arg);
  const label = p.complete ? p.units.map((u) => u.sentence).join(g.phrases.flagsJoin ?? ', ') : phrase(g, 'normalKeys');
  chips.push({ text: arg, label, kind: 'arg' });
  return unit(chips, exSentence(c, { arg }));
}

/** :!cmd 和 :{range}!cmd */
function parseShell(c: Ctx, arg: string): ParseUnit {
  const { g, chips } = c;
  if (!arg) {
    chips.push({ text: '', label: phrase(g, 'missingArg'), kind: 'unknown' });
    return unit(chips, '');
  }
  chips.push({ text: arg, label: phrase(g, 'shellCmd', { cmd: arg }), kind: 'arg' });
  const t = c.cmd.text;
  if (c.explicitRange && t.sentenceRange) return unit(chips, fill(t.sentenceRange, { range: c.range, arg }));
  return unit(chips, exSentence(c, { arg }));
}

/** 文件名参数：:w file、:e ++enc=utf-8、:w !sudo tee %、:r !cmd */
function parseFileArg(c: Ctx, arg: string): ParseUnit {
  const { g, chips } = c;
  // :w! 之外的 !：:r!cmd、:w !cmd
  if (arg.startsWith('!')) {
    const cmd = arg.slice(1).trim();
    if (!cmd || !c.cmd.text.sentenceShell) {
      chips.push({ text: arg, label: '', kind: 'unknown' });
      return unit(chips, '');
    }
    chips.push({ text: arg, label: phrase(g, 'shellCmd', { cmd }), kind: 'arg' });
    return unit(chips, exSentence(c, { arg: cmd, shell: true }));
  }
  let rest = arg;
  const opts: string[] = [];
  for (let m = /^\+\+(\w+)=(\S+)\s*/.exec(rest); m; m = /^\+\+(\w+)=(\S+)\s*/.exec(rest)) {
    const label = phrase(g, 'fileOpt', { opt: m[1], value: m[2] });
    chips.push({ text: `++${m[1]}=${m[2]}`, label, kind: 'option' });
    opts.push(label);
    rest = rest.slice(m[0].length);
  }
  if (rest) chips.push({ text: rest, label: rest === '%' ? phrase(g, 'currentFile') : phrase(g, 'fileName', { file: rest }), kind: 'arg' });
  const s = exSentence(c, { arg: rest || undefined });
  return unit(chips, opts.length ? phrase(g, 'withFlags', { text: s, flags: opts.join(g.phrases.flagsJoin ?? ', ') }) : s);
}

/** :set 的参数：nu nonu invnu nu! nu? nu& ts=4 sw+=2 */
function parseSetArgs(c: Ctx, arg: string): ParseUnit {
  const { g, chips } = c;
  const items = arg.split(/(?<!\\)\s+/).filter(Boolean);
  if (!items.length) return unit(chips, exSentence(c, {}));
  const labels: string[] = [];
  for (const a of items) {
    const m = /^(no|inv)?([a-z]+)(\?|!|&|([-+^]?=)(.*))?$/.exec(a);
    let label: string | undefined;
    if (m) {
      const [, pre, rawName, suffix, op, value] = m;
      // 先按完整写法找（nowrap 不是选项名，number 是），再去掉 no / inv 前缀
      let opt = findOption(g, (pre ?? '') + rawName);
      let prefix: string | undefined;
      if (opt) prefix = undefined;
      else if (pre) {
        opt = findOption(g, rawName);
        prefix = pre;
      }
      if (opt) {
        const t = opt.text;
        const isBool = opt.type === 'bool';
        const values = { name: t.name ?? opt.name, option: prefix ? rawName : (pre ?? '') + rawName, value };
        if (op) label = isBool || prefix ? undefined : phrase(g, op === '+=' ? 'setAdd' : op === '-=' ? 'setRemove' : op === '^=' ? 'setPrepend' : 'setValue', values);
        else if (suffix === '?') label = prefix ? undefined : phrase(g, 'setQuery', values);
        else if (suffix === '&') label = prefix ? undefined : phrase(g, 'setDefault', values);
        else if (suffix === '!' || prefix === 'inv') label = isBool && !(suffix === '!' && prefix) ? phrase(g, 'setToggle', values) : undefined;
        else if (prefix === 'no') label = isBool ? (t.off ?? phrase(g, 'setOff', values)) : undefined;
        else label = isBool ? (t.on ?? phrase(g, 'setOn', values)) : phrase(g, 'setQuery', values);
      }
    }
    if (label === undefined) chips.push({ text: a, label: '', kind: 'unknown' });
    else {
      chips.push({ text: a, label, kind: 'option' });
      labels.push(label);
    }
  }
  return unit(chips, labels.join(g.phrases.flagsJoin ?? ', '));
}
