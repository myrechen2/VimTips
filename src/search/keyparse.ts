// 按键反查：精确匹配（条目主按键和变体模板）+ 普通模式语法解析。
//
// 普通模式语法：["寄存器][次数]操作符[次数](动作 | 文本对象 | 重复操作符)
// 词典来自 content/grammar.yaml（bundle.grammar）。
import type { ContentBundle, Entry, Grammar } from '../content/types';
import { fill } from '../lib/format';
import { normalizeKeys } from './normalize';
import type { ExactMatch, KeyParse } from './types';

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

/**
 * 普通模式语法解析。
 *
 * TODO（搜索与反查模块）：按 ["寄存器][次数]操作符[次数](动作 | 文本对象 | 重复操作符) 拆分，
 * 每段输出一个 Chip，并用 grammar 里的句子模板拼出 sentence。示例见方案文档「搜索设计」：
 *   d3w → d 删除 + 3w 向后 3 个单词 →「删除光标后的 3 个单词」
 *   "ayy →「把当前行复制到寄存器 a」
 *   dq → d 删除 + q 未识别（不编造含义）
 * 以 : 开头交给 exparse.parseEx，以 / ? 开头交给 exparse.parseSearch。
 */
export function parseKeys(grammar: Grammar, input: string): KeyParse {
  void grammar;
  const normalized = normalizeKeys(input);
  return {
    input,
    normalized,
    units: [{ kind: 'normal', chips: [{ text: normalized, label: '', kind: 'unknown' }], sentence: '', ok: false }],
    complete: false,
  };
}

/**
 * 模式判断第 3 条用：输入能否作为「一条命令」被完整解析（或精确匹配到条目）。
 * 多条命令拼接（如 delete = d e l e t e）不算，避免英文单词被当成按键。
 */
export function canParseAsSingleCommand(bundle: ContentBundle, input: string): boolean {
  if (matchExact(bundle, input).length > 0) return true;
  const p = parseKeys(bundle.grammar, input);
  return p.complete && p.units.length === 1;
}
