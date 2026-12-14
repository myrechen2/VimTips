// 按键反查：精确匹配（条目主按键和变体模板）+ 普通模式语法解析。
//
// 普通模式语法：["寄存器][次数]操作符[次数](动作 | 文本对象 | 重复操作符)
// 词典来自 content/grammar.yaml（bundle.grammar）。输入可以是多条命令连在一起（如 ggdG、<C-v>jjI#<Esc>），
// 每条命令输出一个 ParseUnit；以 : 开头的部分交给 exparse.parseEx，以 / ? 开头的交给 exparse.parseSearch。
// 无法识别的部分输出 kind: 'unknown' 的 Chip，并停止解析后面的按键，不猜测含义。
import type { ContentBundle, Entry, Grammar, GrammarItem } from '../content/types';
import { fill } from '../lib/format';
import { normalizeKeys, tokenizeKeys } from './normalize';
import { parseEx, parseSearch } from './exparse';
import type { Chip, ExactMatch, KeyParse, ParseUnit } from './types';

/** 占位符 → 正则。{pattern} {text} 等匹配任意文本 */
const PLACEHOLDER: Record<string, string> = {
  n: '(\\d+)',
  char: '(<[A-Za-z][A-Za-z0-9-]*>|.)',
  reg: '([a-zA-Z0-9"\\-*+_.:%#/=])',
  mark: "([a-zA-Z0-9'`\\[\\]<>.^\"])",
  a: "(\\d+|\\.|\\$|'[a-z<>])",
  b: "(\\d+|\\.|\\$|'[a-z<>])",
  c: "(\\d+|\\.|\\$|'[a-z<>])",
  pattern: '(.+?)',
  text: '(.*?)',
  file: '(.+?)',
  cmd: '(.+?)',
  motion: '(.+?)',
  option: '([a-z]+)',
};

export interface CompiledTemplate {
  template: string;
  regex: RegExp;
  names: string[];
  /** 不含占位符的模板优先 */
  literal: boolean;
}

const cache = new Map<string, CompiledTemplate>();

export function compileTemplate(template: string): CompiledTemplate {
  const hit = cache.get(template);
  if (hit) return hit;
  const norm = normalizeKeys(template);
  const names: string[] = [];
  let src = '';
  let last = 0;
  for (const m of norm.matchAll(/\{([a-z]+)\}/g)) {
    src += escapeRe(norm.slice(last, m.index));
    const name = m[1];
    src += PLACEHOLDER[name] ?? '(.+?)';
    names.push(name);
    last = m.index! + m[0].length;
  }
  src += escapeRe(norm.slice(last));
  const compiled = { template, regex: new RegExp(`^${src}$`), names, literal: names.length === 0 };
  cache.set(template, compiled);
  return compiled;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 输入与一个模板比对，命中时返回占位符的值 */
export function matchTemplate(template: string, input: string): Record<string, string> | null {
  const c = compileTemplate(template);
  const m = c.regex.exec(normalizeKeys(input));
  if (!m) return null;
  const values: Record<string, string> = {};
  c.names.forEach((n, i) => (values[n] = m[i + 1]));
  return values;
}

/** 与一个条目的主按键和变体模板比对 */
export function matchEntry(entry: Entry, input: string): ExactMatch[] {
  const out: ExactMatch[] = [];
  for (const k of entry.keys) {
    const values = matchTemplate(k, input);
    if (values) out.push({ entryId: entry.id, template: k, values, text: fill(entry.title, values) });
  }
  for (const v of entry.variants) {
    // 指向独立条目的变体由那个条目自己匹配，避免重复
    if (v.ref) continue;
    const values = matchTemplate(v.keys, input);
    if (values) out.push({ entryId: entry.id, variantId: v.id, template: v.keys, values, text: fill(v.text, values) });
  }
  return out;
}

/** 精确匹配所有条目。排序：不含占位符的在前，其次主按键在前、变体在后 */
export function matchExact(bundle: ContentBundle, input: string): ExactMatch[] {
  const rank = (m: ExactMatch) => (compileTemplate(m.template).literal ? 0 : 2) + (m.variantId ? 1 : 0);
  return bundle.entries.flatMap((e) => matchEntry(e, input)).sort((a, b) => rank(a) - rank(b));
}

// ---------------------------------------------------------------------------
// 普通模式语法解析
// ---------------------------------------------------------------------------

type Mode = 'normal' | 'visual' | 'visual-line' | 'visual-block' | 'insert' | 'replace';

interface Indexed {
  item: GrammarItem;
  toks: string[];
}

interface GrammarIndex {
  operators: Indexed[];
  motions: Indexed[];
  textobjects: Indexed[];
  normal: Indexed[];
  insert: Indexed[];
}

const indexCache = new WeakMap<Grammar, GrammarIndex>();

function indexOf(g: Grammar): GrammarIndex {
  let idx = indexCache.get(g);
  if (!idx) {
    const build = (list: GrammarItem[] | undefined) =>
      (list ?? []).map((item) => ({ item, toks: tokenizeKeys(item.key) })).sort((a, b) => b.toks.length - a.toks.length);
    idx = {
      operators: build(g.operators),
      motions: build(g.motions),
      textobjects: build(g.textobjects),
      normal: build(g.normal),
      insert: build(g.insert),
    };
    indexCache.set(g, idx);
  }
  return idx;
}

/** 在 toks[i] 处找最长的词典项（列表已按长度降序） */
function longest(list: Indexed[], toks: string[], i: number): Indexed | undefined {
  return list.find((x) => x.toks.every((t, k) => toks[i + k] === t));
}

const REG = /^[a-zA-Z0-9"\-*+_.:%#/=]$/;
const MARK = /^[a-zA-Z0-9'`[\]<>.^"]$/;
const isVisual = (m: Mode) => m.startsWith('visual');
/** 可视模式里执行后仍留在可视模式的命令（跳到选区另一端、滚屏） */
const KEEPS_VISUAL = new Set(['o', 'O', 'zz', 'zt', 'zb', '<C-f>', '<C-b>', '<C-d>', '<C-u>', '<C-e>', '<C-y>']);

/** 读次数：1-9 开头的数字（0 是「行首」动作） */
function readCount(toks: string[], i: number): { n: number; text: string; len: number } | undefined {
  if (!/^[1-9]$/.test(toks[i] ?? '')) return undefined;
  let j = i;
  while (/^[0-9]$/.test(toks[j] ?? '')) j++;
  const text = toks.slice(i, j).join('');
  return { n: Number(text), text, len: j - i };
}

interface ArgResult {
  values: Record<string, string>;
  text: string;
  len: number;
}

/** 读词典项后面的参数；缺参数或参数不合法时返回 undefined */
function readArg(item: GrammarItem, toks: string[], i: number): ArgResult | undefined {
  const t = toks[i];
  switch (item.arg) {
    case undefined:
      return { values: {}, text: '', len: 0 };
    case 'char':
      if (t === undefined || t === '<Esc>') return undefined;
      return { values: { char: t }, text: t, len: 1 };
    case 'reg':
      if (t === undefined || !REG.test(t)) return undefined;
      return { values: { reg: t }, text: t, len: 1 };
    case 'mark':
      if (t === undefined || !MARK.test(t)) return undefined;
      return { values: { mark: t }, text: t, len: 1 };
    case 'pattern': {
      let j = i;
      while (j < toks.length && toks[j] !== '<CR>') j++;
      const pattern = toks.slice(i, j).join('');
      const cr = j < toks.length ? 1 : 0;
      return { values: { pattern }, text: pattern + (cr ? '<CR>' : ''), len: j - i + cr };
    }
  }
}

interface State {
  g: Grammar;
  idx: GrammarIndex;
  mode: Mode;
  recording: boolean;
}

interface Step {
  unit: ParseUnit;
  next: number;
  /** 遇到未识别的按键，后面不再解析 */
  stop?: boolean;
}

const phrase = (g: Grammar, key: string, values: Record<string, string | number | undefined> = {}) =>
  fill(g.phrases[key] ?? '', values);

/** 寄存器的说明：特殊寄存器有专门的说法，大写字母表示追加 */
export function registerLabel(g: Grammar, reg: string): string {
  const special = g.phrases[`reg_${reg}`];
  if (special) return special;
  if (/^[A-Z]$/.test(reg)) return phrase(g, g.phrases.registerAppend ? 'registerAppend' : 'register', { reg: reg.toLowerCase() });
  return phrase(g, 'register', { reg });
}

/** 动作的说明。kind=move 单独移动，kind=target 作为操作范围 */
function motionText(g: Grammar, item: GrammarItem, kind: 'move' | 'target', n: number | undefined, values: Record<string, string>): string {
  const t = item.text;
  if (n !== undefined && t[kind]) return fill(t[kind], { ...values, n });
  const base = fill(t[`${kind}1`] ?? t.name ?? item.key, values);
  return n !== undefined ? phrase(g, 'repeat', { text: base, n }) : base;
}

function unknownChip(toks: string[], i: number): Chip {
  return { text: toks.slice(i).join(''), label: '', kind: 'unknown' };
}

function finish(chips: Chip[], sentence: string, toks: string[], start: number, next: number, extra: Partial<ParseUnit> = {}): Step {
  const ok = chips.every((c) => c.kind !== 'unknown');
  return {
    unit: { kind: 'normal', chips, sentence: ok ? sentence : '', ok, source: toks.slice(start, next).join(''), ...extra },
    next,
    stop: !ok,
  };
}

function fail(chips: Chip[], toks: string[], start: number, i: number): Step {
  chips.push(unknownChip(toks, i));
  return finish(chips, '', toks, start, toks.length);
}

/** 解析一条命令（普通模式或可视模式） */
function parseCommand(st: State, toks: string[], start: number): Step {
  const { g, idx } = st;
  const chips: Chip[] = [];
  let i = start;
  const visual = isVisual(st.mode);

  // 寄存器
  let reg: string | undefined;
  if (toks[i] === '"') {
    const r = toks[i + 1];
    if (r === undefined || !REG.test(r)) return fail(chips, toks, start, i);
    reg = r;
    chips.push({ text: `"${r}`, label: registerLabel(g, r), kind: 'register' });
    i += 2;
  }

  // 次数
  const c1 = readCount(toks, i);
  if (c1) i += c1.len;
  const countChip = (): Chip => ({ text: c1!.text, label: phrase(g, 'count', { n: c1!.n }), kind: 'count' });

  const tok = toks[i];
  if (tok === undefined) {
    // 只输入了寄存器或次数，命令还没输完
    if (c1) chips.push(countChip());
    chips.push({ text: '', label: phrase(g, 'missingArg'), kind: 'unknown' });
    return finish(chips, '', toks, start, i);
  }

  // 命令行：: 后面到 <CR> 为止交给 parseEx
  if (tok === ':' && !reg) {
    let j = i + 1;
    while (j < toks.length && toks[j] !== '<CR>') j++;
    let body = toks.slice(i + 1, j).join('');
    if (c1) body = (c1.n > 1 ? `.,.+${c1.n - 1}` : '.') + body;
    const unit = body || j < toks.length ? parseEx(g, `:${body}`, { visual }) : enterCmdline(g);
    const next = j < toks.length ? j + 1 : j;
    if (j < toks.length) st.mode = 'normal';
    return { unit: { ...unit, source: toks.slice(start, next).join('') }, next, stop: !unit.ok };
  }

  // 停止录制宏
  if (tok === 'q' && st.recording && !reg && !c1) {
    st.recording = false;
    chips.push({ text: 'q', label: phrase(g, 'stopRecording'), kind: 'command' });
    return finish(chips, phrase(g, 'stopRecording'), toks, start, i + 1);
  }

  // 在当前位置找最长的操作符 / 普通命令 / 动作（可视模式里还有文本对象），等长时按这个顺序优先
  const cands: [Indexed | undefined, 'operator' | 'normal' | 'motion' | 'textobj'][] = [
    [longest(idx.operators, toks, i), 'operator'],
    [longest(idx.normal, toks, i), 'normal'],
    [longest(idx.motions, toks, i), 'motion'],
    [visual ? longest(idx.textobjects, toks, i) : undefined, 'textobj'],
  ];
  let best: [Indexed, (typeof cands)[number][1]] | undefined;
  for (const [x, kind] of cands) if (x && (!best || x.toks.length > best[0].toks.length)) best = [x, kind];
  if (!best) {
    if (c1) chips.push(countChip());
    return fail(chips, toks, start, i);
  }
  const [hit, kind] = best;

  if (kind === 'operator') return parseOperator(st, toks, start, i, chips, hit, reg, c1);
  if (kind === 'normal') return parseNormalItem(st, toks, start, i, chips, hit, reg, c1);

  // 动作 / 文本对象（单独使用：移动光标；可视模式：扩大选区）
  if (reg) return fail(chips, toks, start, i);
  i += hit.toks.length;
  if (kind === 'textobj') {
    const label = hit.item.text.name ?? hit.item.key;
    chips.push({ text: (c1?.text ?? '') + hit.item.key, label, kind: 'textobj' });
    return finish(chips, phrase(g, 'extendSelection', { text: label }), toks, start, i);
  }
  const arg = readArg(hit.item, toks, i);
  if (!arg) {
    chips.push({ text: (c1?.text ?? '') + hit.item.key, label: hit.item.text.name ?? '', kind: 'motion' });
    return fail(chips, toks, start, i);
  }
  // / 和 ? 单独使用时是搜索，交给 parseSearch 逐项解释模式
  if ((hit.item.key === '/' || hit.item.key === '?') && !c1 && !visual) {
    const unit = parseSearch(g, hit.item.key + arg.values.pattern);
    const next = i + arg.len;
    return { unit: { ...unit, source: toks.slice(start, next).join('') }, next, stop: !unit.ok };
  }
  i += arg.len;
  let text = motionText(g, hit.item, 'move', c1?.n, arg.values);
  chips.push({ text: (c1?.text ?? '') + hit.item.key + arg.text, label: text, kind: 'motion' });
  if (visual) text = phrase(g, 'extendSelection', { text });
  return finish(chips, text, toks, start, i);
}

function enterCmdline(g: Grammar): ParseUnit {
  const label = phrase(g, 'enterCmdline');
  return { kind: 'ex', chips: [{ text: ':', label, kind: 'command' }], sentence: label, ok: true };
}

/** 操作符 + 范围 */
function parseOperator(
  st: State,
  toks: string[],
  start: number,
  i: number,
  chips: Chip[],
  op: Indexed,
  reg: string | undefined,
  c1: { n: number; text: string } | undefined,
): Step {
  const { g, idx } = st;
  const opText = op.item.text;
  const sentenceFor = (target: string) => {
    const values = { target, reg, register: reg ? registerLabel(g, reg) : undefined };
    if (reg && opText.sentenceReg) return fill(opText.sentenceReg, values);
    const s = fill(opText.sentence ?? opText.name ?? op.item.key, values);
    return reg ? phrase(g, 'withRegister', { text: s, register: values.register }) : s;
  };
  if (c1) chips.push({ text: c1.text, label: phrase(g, 'count', { n: c1.n }), kind: 'count' });
  chips.push({ text: op.item.key, label: opText.name ?? '', kind: 'operator' });
  i += op.toks.length;

  // 可视模式：操作符直接作用于选区
  if (isVisual(st.mode)) {
    st.mode = op.item.enters === 'insert' ? 'insert' : 'normal';
    const step = finish(chips, sentenceFor(phrase(g, 'selection')), toks, start, i);
    return st.mode === 'insert' ? continueInsert(st, toks, start, step, undefined, c1?.n) : step;
  }

  const c2 = readCount(toks, i);
  if (c2) i += c2.len;
  const n = c1 || c2 ? (c1?.n ?? 1) * (c2?.n ?? 1) : undefined;
  const pre = c2?.text ?? '';

  let target: string;
  let range: string;
  // 操作符连按两次（dd yy >> gUU gUgU）表示整行
  const doubledLen = op.toks.every((t, k) => toks[i + k] === t)
    ? op.toks.length
    : op.toks.length === 2 && toks[i] === op.toks[1]
      ? 1
      : 0;
  const obj = longest(idx.textobjects, toks, i);
  const motion = longest(idx.motions, toks, i);
  if (doubledLen) {
    target = n !== undefined && n > 1 ? phrase(g, 'lines', { n }) : phrase(g, 'line');
    range = 'line';
    chips.push({ text: pre + toks.slice(i, i + doubledLen).join(''), label: target, kind: 'motion' });
    i += doubledLen;
  } else if (obj && (!motion || obj.toks.length >= motion.toks.length)) {
    const name = obj.item.text.name ?? obj.item.key;
    target = n !== undefined && n > 1 ? phrase(g, 'textobjCount', { text: name, n }) : name;
    range = obj.item.key;
    chips.push({ text: pre + obj.item.key, label: target, kind: 'textobj' });
    i += obj.toks.length;
  } else if (motion) {
    i += motion.toks.length;
    const arg = readArg(motion.item, toks, i);
    if (!arg) {
      chips.push({ text: pre + motion.item.key, label: motion.item.text.name ?? '', kind: 'motion' });
      return fail(chips, toks, start, i);
    }
    i += arg.len;
    target = motionText(g, motion.item, 'target', n, arg.values);
    range = motion.item.key;
    chips.push({ text: pre + motion.item.key + arg.text, label: target, kind: 'motion' });
  } else {
    if (c2) chips.push({ text: c2.text, label: phrase(g, 'count', { n: c2.n }), kind: 'count' });
    return fail(chips, toks, start, i);
  }

  const step = finish(chips, sentenceFor(target), toks, start, i, { grammar: { operator: op.item.key, range } });
  if (op.item.enters === 'insert') {
    st.mode = 'insert';
    return continueInsert(st, toks, start, step, undefined, undefined);
  }
  return step;
}

/** 不带操作符的普通模式命令（x p u i v q @ …） */
function parseNormalItem(
  st: State,
  toks: string[],
  start: number,
  i: number,
  chips: Chip[],
  hit: Indexed,
  reg: string | undefined,
  c1: { n: number; text: string } | undefined,
): Step {
  const { g } = st;
  const item = hit.item;
  const t = item.text;
  i += hit.toks.length;
  const arg = readArg(item, toks, i);
  const keyText = (c1?.text ?? '') + item.key;
  if (!arg) {
    chips.push({ text: keyText, label: fill(t.name ?? '', { reg: '…', char: '…', mark: '…' }), kind: 'command' });
    chips.push({ text: '', label: phrase(g, 'missingArg'), kind: 'unknown' });
    return finish(chips, '', toks, start, i);
  }
  i += arg.len;
  const values: Record<string, string | number | undefined> = {
    ...arg.values,
    n: c1?.n,
    register: reg ? registerLabel(g, reg) : undefined,
  };

  let usedReg = false;
  let usedCount = false;
  let text: string;
  const visual = isVisual(st.mode);
  if (visual && st.mode === 'visual-block' && t.visualBlock) text = t.visualBlock;
  else if (visual && t.visual) text = t.visual;
  else if (item.key === '@' && arg.values.reg === ':' && t.colon) text = t.colon;
  else if (reg && t.sentenceReg) {
    text = t.sentenceReg;
    usedReg = true;
  } else if (c1 && t.count) {
    text = t.count;
    usedCount = true;
  } else text = t.name ?? item.key;
  text = fill(text, values);
  const label = text;
  if (c1 && !usedCount) text = phrase(g, 'repeat', { text, n: c1.n });
  if (reg && !usedReg) text = phrase(g, 'withRegister', { text, register: values.register as string });
  chips.push({ text: keyText + arg.text, label, kind: 'command' });

  // 模式变化
  if (item.key === 'q' && arg.values.reg) st.recording = true;
  const enters = item.enters;
  if (enters === 'visual' || enters === 'visual-line' || enters === 'visual-block') {
    // 可视模式里再按同一种可视键是退出；gv 在可视模式里是互换选区，仍留在可视模式
    if (!(visual && item.key === 'gv')) st.mode = visual && st.mode === enters ? 'normal' : enters;
  } else if (item.key === '<Esc>') {
    st.mode = 'normal';
  } else if (visual && !enters && !KEEPS_VISUAL.has(item.key)) {
    // 可视模式里执行完命令（x J u U ~ r p …）回到普通模式
    st.mode = 'normal';
  }
  if (enters === 'insert' || enters === 'replace') {
    const block = st.mode === 'visual-block';
    st.mode = enters;
    const step = finish(chips, text, toks, start, i);
    return continueInsert(st, toks, start, step, block ? undefined : t.text, c1?.n);
  }
  return finish(chips, text, toks, start, i);
}

/**
 * 进入插入模式后，继续解析输入的文字和插入模式按键，直到 <Esc>，都算同一条命令。
 * @param textTemplate 输入了纯文字时的句子模板（如「在行尾追加 {text}」）
 */
function continueInsert(st: State, toks: string[], start: number, step: Step, textTemplate: string | undefined, n: number | undefined): Step {
  const { g, idx } = st;
  const chips = step.unit.chips;
  let i = step.next;
  let typed = '';
  let special = false;
  let closed = false;
  const flush = () => {
    if (typed) chips.push({ text: typed, label: phrase(g, 'typedText'), kind: 'arg' });
  };
  let allTyped = '';
  while (i < toks.length) {
    const ins = longest(idx.insert, toks, i);
    if (!ins) {
      const tok = toks[i];
      // <Left> 等插入模式里没有收录的特殊键：不猜测
      if (tok.length > 1 && tok.startsWith('<')) {
        flush();
        typed = '';
        chips.push(unknownChip(toks, i));
        i = toks.length;
        break;
      }
      typed += tok;
      allTyped += tok;
      i++;
      continue;
    }
    flush();
    typed = '';
    i += ins.toks.length;
    if (ins.item.enters === 'normal') {
      chips.push({ text: ins.item.key, label: ins.item.text.name ?? '', kind: 'command' });
      closed = true;
      st.mode = 'normal';
      break;
    }
    special = true;
    const arg = readArg(ins.item, toks, i);
    if (!arg) {
      chips.push({ text: ins.item.key, label: '', kind: 'unknown' });
      i = toks.length;
      break;
    }
    i += arg.len;
    const values = { ...arg.values, register: arg.values.reg ? registerLabel(g, arg.values.reg) : undefined };
    chips.push({ text: ins.item.key + arg.text, label: fill(ins.item.text.name ?? '', values), kind: 'command' });
    if (ins.item.key === '<C-o>') {
      // 临时执行一条普通模式命令
      const saved = st.mode;
      st.mode = 'normal';
      const sub = parseCommand(st, toks, i);
      st.mode = saved;
      chips.push(...sub.unit.chips);
      i = sub.next;
      if (!sub.unit.ok) break;
    }
  }
  flush();
  const ok = chips.every((c) => c.kind !== 'unknown');
  let sentence = step.unit.sentence;
  if (ok && allTyped && !special && textTemplate) {
    sentence = fill(textTemplate, { text: allTyped });
    if (n !== undefined && n > 1) sentence = phrase(g, 'repeat', { text: sentence, n });
  }
  return {
    unit: {
      ...step.unit,
      chips,
      ok,
      sentence: ok ? sentence : '',
      source: toks.slice(start, i).join(''),
      open: !closed && allTyped.length > 0,
    },
    next: i,
    stop: !ok,
  };
}

/**
 * 普通模式语法解析。示例见方案文档「搜索设计」：
 *   d3w → d 删除 + 3w 向后 3 个单词 →「删除光标后的 3 个单词」
 *   "ayy →「把当前行复制到寄存器 a」
 *   dq → d 删除 + q 未识别（不编造含义）
 * 以 : 开头（或中间出现 :）交给 exparse.parseEx，以 / ? 开头交给 exparse.parseSearch。
 */
export function parseKeys(grammar: Grammar, input: string): KeyParse {
  const normalized = normalizeKeys(input);
  const toks = tokenizeKeys(normalized);
  const st: State = { g: grammar, idx: indexOf(grammar), mode: 'normal', recording: false };
  const units: ParseUnit[] = [];
  let i = 0;
  while (i < toks.length) {
    const step = parseCommand(st, toks, i);
    units.push(step.unit);
    if (step.stop || step.next <= i) break;
    i = step.next;
  }
  return { input, normalized, units, complete: units.length > 0 && units.every((u) => u.ok) };
}

/**
 * 模式判断第 3 条用：输入能否作为「一条命令」被完整解析（或精确匹配到条目）。
 * 多条命令拼接（如 delete = de l e te）不算，进入插入模式后输入了文字但没按 Esc 的也不算（如 split = s + plit），
 * 避免英文单词被当成按键。
 */
export function canParseAsSingleCommand(bundle: ContentBundle, input: string): boolean {
  if (matchExact(bundle, input).length > 0) return true;
  const p = parseKeys(bundle.grammar, input);
  return p.complete && p.units.length === 1 && !p.units[0].open;
}
