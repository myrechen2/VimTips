// 搜索入口：一个搜索框同时支持「按意思搜」和「按键反查」。
// UI 只调用 search()；内部按 detect → keyparse/exparse → keyword 的顺序组合结果。
import { detectMode } from './detect';
import { canParseAsSingleCommand, matchExact, parseKeys } from './keyparse';
import { parseEx, parseSearch } from './exparse';
import { keywordSearch } from './keyword';
import { normalizeKeys } from './normalize';
import type { KeyParse, SearchContext, SearchOutput, SearchResult } from './types';

export type * from './types';

function parseAny(ctx: SearchContext, q: string): KeyParse {
  const normalized = normalizeKeys(q);
  if (normalized.startsWith(':')) {
    const unit = parseEx(ctx.bundle.grammar, normalized);
    return { input: q, normalized, units: [unit], complete: unit.ok };
  }
  if (/^[/?]/.test(normalized)) {
    const unit = parseSearch(ctx.bundle.grammar, normalized);
    return { input: q, normalized, units: [unit], complete: unit.ok };
  }
  return parseKeys(ctx.bundle.grammar, normalized);
}

function keyResults(ctx: SearchContext, q: string): SearchResult[] {
  const seen = new Set<string>();
  const out: SearchResult[] = [];
  for (const m of matchExact(ctx.bundle, q)) {
    if (seen.has(m.entryId)) continue;
    const entry = ctx.bundle.entries.find((e) => e.id === m.entryId);
    if (!entry || (ctx.hideAdvanced && entry.level === 'advanced')) continue;
    seen.add(m.entryId);
    out.push({ entry, score: 100, via: 'keys', variantId: m.variantId, values: m.values });
  }
  return out;
}

export function search(query: string, ctx: SearchContext): SearchOutput {
  const q = query.trim();
  if (!q) return { mode: 'keyword', results: [] };

  const mode = ctx.forcedMode ?? detectMode(q, (s) => canParseAsSingleCommand(ctx.bundle, s));
  if (mode === 'keyword') return { mode, results: keywordSearch(q, ctx) };

  const parse = parseAny(ctx, q);
  const exact = keyResults(ctx, q);
  if (mode === 'keys') return { mode, parse, results: exact };

  const ids = new Set(exact.map((r) => r.entry.id));
  return { mode, parse, results: [...exact, ...keywordSearch(q, ctx).filter((r) => !ids.has(r.entry.id))] };
}
