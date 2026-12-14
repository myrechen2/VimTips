// 模式判断（按顺序，命中即停）：
// 1. 以 : / ? " @ 开头，或包含 <C-、Ctrl、^ 加字母 → 按键模式
// 2. 含中文 → 关键词模式
// 3. 全是 ASCII、没有空格、并且能被按键解析器完整解析 → 两种都做
// 4. 其余 → 关键词模式
import { hasCJK } from './normalize';
import type { SearchMode } from './types';

export function looksLikeKeys(q: string): boolean {
  const s = q.trim();
  return /^[:：/?"@]/.test(s) || /<C-|ctrl/i.test(s) || /\^[A-Za-z]/.test(s);
}

/**
 * @param canParse 按键解析器能否把整个输入当作一条命令完整解析（或精确匹配到条目）
 */
export function detectMode(q: string, canParse: (q: string) => boolean): SearchMode {
  const s = q.trim();
  if (!s) return 'keyword';
  if (looksLikeKeys(s)) return 'keys';
  if (hasCJK(s)) return 'keyword';
  if (/^[\x21-\x7e]+$/.test(s) && canParse(s)) return 'both';
  return 'keyword';
}
