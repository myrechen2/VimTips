// 字母由来索引：把所有条目里的「字母由来 / 记忆法」汇总成一张表，按按键排序。
import type { ContentBundle } from '../content/types';

export interface OriginItem {
  key: string;
  kind: 'etymology' | 'mnemonic';
  word?: string;
  note: string;
  /** 出自哪条命令（Enter 打开它的详情） */
  entryId: string;
  entryTitle: string;
  entryKeys: string;
}

const cache = new WeakMap<ContentBundle, OriginItem[]>();

/** 排序：先按小写字母，再小写在前（y 在 Y 前），符号和 <C-x> 排最后 */
function sortKey(k: string): string {
  const special = /^[a-zA-Z]/.test(k) ? '0' : '1';
  return `${special}${k.toLowerCase()}${k === k.toLowerCase() ? '0' : '1'}`;
}

export function originIndex(bundle: ContentBundle): OriginItem[] {
  const hit = cache.get(bundle);
  if (hit) return hit;
  const seen = new Set<string>();
  const out: OriginItem[] = [];
  for (const e of bundle.entries) {
    for (const o of e.origin) {
      // 同一个字母、同一种说法只列一次
      const sig = `${o.key}\u0000${o.kind}\u0000${o.word ?? ''}`;
      if (seen.has(sig)) continue;
      seen.add(sig);
      out.push({ ...o, entryId: e.id, entryTitle: e.title, entryKeys: e.keys[0] });
    }
  }
  out.sort((a, b) => sortKey(a.key).localeCompare(sortKey(b.key)));
  cache.set(bundle, out);
  return out;
}
