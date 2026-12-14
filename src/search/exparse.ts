// 命令行解析：:[范围]命令[!] [参数]；以及 / ? 搜索。
import type { Grammar, ExCommand } from '../content/types';
import type { ParseUnit } from './types';

/**
 * 按 Vim 的最短缩写规则找命令：输入必须是完整名的前缀，且不短于最短缩写。
 * 如 s → substitute，vs → vsplit。
 */
export function findExCommand(grammar: Grammar, typed: string): ExCommand | undefined {
  return grammar.ex.find((c) => c.name.startsWith(typed) && typed.startsWith(c.abbr));
}

/**
 * 解析 :[范围]命令[!] [参数]。
 *
 * TODO（搜索与反查模块）：
 * - 范围：% n n,m . $ '<,'> .,+3
 * - :s 和 :g 额外解析分隔符、模式、替换内容和标志位（g c i I n）
 * - :set 解析选项名（nu paste hls ic …），含 no 前缀、? 和 =值
 * - 无法识别的部分输出 kind: 'unknown' 的 Chip，不猜测含义
 */
export function parseEx(grammar: Grammar, input: string): ParseUnit {
  const body = input.replace(/^:/, '');
  const name = body.match(/^[a-zA-Z]+/)?.[0] ?? '';
  const cmd = name ? findExCommand(grammar, name) : undefined;
  if (cmd && body === name) {
    return { kind: 'ex', chips: [{ text: `:${name}`, label: cmd.text.name ?? cmd.name, kind: 'command' }], sentence: cmd.text.name ?? '', ok: true };
  }
  return { kind: 'ex', chips: [{ text: input, label: '', kind: 'unknown' }], sentence: '', ok: false };
}

/**
 * 解析 /pattern 或 ?pattern：说明方向、n / N 的用法和模式里常用的正则写法。
 *
 * TODO（搜索与反查模块）：逐个识别 grammar.regex 里的写法并输出 Chip。
 */
export function parseSearch(grammar: Grammar, input: string): ParseUnit {
  const forward = input.startsWith('/');
  const pattern = input.slice(1);
  const tpl = grammar.phrases[forward ? 'searchForward' : 'searchBackward'] ?? '';
  return {
    kind: 'search',
    chips: [
      { text: input[0], label: tpl.replace('{pattern}', '').trim(), kind: 'command' },
      { text: pattern, label: '', kind: 'pattern' },
    ],
    sentence: tpl.replace('{pattern}', pattern),
    ok: true,
  };
}
