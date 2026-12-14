// 搜索入口：一个搜索框同时支持「按意思搜」和「按键反查」。
// UI 只调用 search()；内部按 detect → keyparse/exparse → keyword 的顺序组合结果。
//
// 按键反查分四步，前一步有结果也继续做后面的步骤，结果合并显示（方案文档「搜索设计 → 按键反查」）：
// 1. 写法统一（normalizeKeys）
// 2. 整个输入与条目的主按键和变体模板精确匹配              score 100
// 3. 输入含多条命令时（如 ggdG），每条命令再单独精确匹配    score 80
// 4. 语法解析出「操作符 + 范围」时，找 grammar 字段相同的条目  score 70
// 另外把精确匹配条目的相关条目（related）排在后面             score 30
import { detectMode } from './detect';
import { canParseAsSingleCommand, matchExact, parseKeys } from './keyparse';
import { keywordSearch } from './keyword';
import type { KeyParse, SearchContext, SearchOutput, SearchResult } from './types';

export type * from './types';
export { parseKeys } from './keyparse';
export { parseEx, parseSearch } from './exparse';

const SCORE = { exact: 100, unit: 80, grammar: 70, related: 30 } as const;

function keyResults(ctx: SearchContext, q: string, parse: KeyParse): SearchResult[] {
  const seen = new Set<string>();
  const out: SearchResult[] = [];
  const byId = new Map(ctx.bundle.entries.map((e) => [e.id, e]));
  const add = (id: string, score: number, variantId?: string, values?: Record<string, string>) => {
    if (seen.has(id)) return;
    const entry = byId.get(id);
    if (!entry || (ctx.hideAdvanced && entry.level === 'advanced')) return;
    seen.add(id);
    out.push({ entry, score, via: 'keys', variantId, values });
  };

  const exact = matchExact(ctx.bundle, q);
  for (const m of exact) add(m.entryId, SCORE.exact, m.variantId, m.values);

  if (parse.units.length > 1) {
    for (const u of parse.units) {
      if (!u.ok || !u.source) continue;
      for (const m of matchExact(ctx.bundle, u.source)) add(m.entryId, SCORE.unit, m.variantId, m.values);
    }
  }

  for (const u of parse.units) {
    if (!u.grammar) continue;
    const { operator, range } = u.grammar;
    for (const e of ctx.bundle.entries) {
      if (e.grammar?.operator === operator && e.grammar.range === range) add(e.id, SCORE.grammar);
    }
  }

  for (const m of exact) for (const r of byId.get(m.entryId)?.related ?? []) add(r, SCORE.related);
  return out;
}

export function search(query: string, ctx: SearchContext): SearchOutput {
  const q = query.trim();
  if (!q) return { mode: 'keyword', results: [] };

  const mode = ctx.forcedMode ?? detectMode(q, (s) => canParseAsSingleCommand(ctx.bundle, s));
  if (mode === 'keyword') return { mode, results: keywordSearch(q, ctx) };

  const parse = parseKeys(ctx.bundle.grammar, q);
  const keys = keyResults(ctx, q, parse);
  if (mode === 'keys') return { mode, parse, results: keys };

  const ids = new Set(keys.map((r) => r.entry.id));
  return { mode, parse, results: [...keys, ...keywordSearch(q, ctx).filter((r) => !ids.has(r.entry.id))] };
}
