// 关键词搜索。
//
// 方案文档「搜索设计 → 关键词搜索」：
// - 字段权重：标题 ×5、关键词与别名 ×4、一句话说明 ×2、分类名 ×1；另一种语言的标题和关键词按一半计分
// - 规范化 + 同义词展开 + 中文两字切片，得分按查询切片被命中的比例，整段连续命中额外加分
// - 数字当作次数（「删除3行」把带 {n} 变体的条目排前，并高亮变体）
// - 都没有结果时用 Fuse.js 对英文字段模糊匹配兜底
// - 同分时依次比较：已收藏、常用等级（基础 > 常用 > 进阶）、最近使用
//
// TODO（搜索与反查模块）：下面是能用的最简实现（只做切片命中比例），按上面的规则补全。
import type { Entry } from '../content/types';
import { normalizeText, slices } from './normalize';
import type { SearchContext, SearchResult } from './types';

const LEVEL_RANK = { basic: 0, common: 1, advanced: 2 } as const;

function fieldScore(qs: string[], text: string): number {
  if (!qs.length) return 0;
  const t = normalizeText(text).replace(/\s+/g, '');
  const hit = qs.filter((s) => t.includes(s)).length;
  return hit / qs.length;
}

export function scoreEntry(entry: Entry, query: string, ctx: SearchContext): number {
  const qs = slices(query);
  const cats = entry.categories
    .map((id) => ctx.bundle.categories.find((c) => c.id === id)?.name ?? '')
    .join(' ');
  return (
    5 * fieldScore(qs, entry.title) +
    4 * fieldScore(qs, entry.keywords.join(' ')) +
    2 * fieldScore(qs, entry.summary) +
    1 * fieldScore(qs, cats) +
    2.5 * fieldScore(qs, entry.alt.title.join(' ')) +
    2 * fieldScore(qs, entry.alt.keywords.join(' '))
  );
}

/** 同分时的排序：已收藏 → 常用等级 → 最近使用 */
export function tieBreak(a: Entry, b: Entry, ctx: SearchContext): number {
  const fav = Number(ctx.favorites.has(b.id)) - Number(ctx.favorites.has(a.id));
  if (fav) return fav;
  const lvl = LEVEL_RANK[a.level] - LEVEL_RANK[b.level];
  if (lvl) return lvl;
  const ra = ctx.recent.indexOf(a.id);
  const rb = ctx.recent.indexOf(b.id);
  return (ra < 0 ? Infinity : ra) - (rb < 0 ? Infinity : rb);
}

export function keywordSearch(query: string, ctx: SearchContext): SearchResult[] {
  const results: SearchResult[] = [];
  for (const entry of ctx.bundle.entries) {
    if (ctx.hideAdvanced && entry.level === 'advanced') continue;
    const score = scoreEntry(entry, query, ctx);
    if (score >= 2) results.push({ entry, score, via: 'keyword' });
  }
  return results.sort((a, b) => b.score - a.score || tieBreak(a.entry, b.entry, ctx));
}
