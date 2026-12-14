// 关键词搜索（方案文档「搜索设计 → 关键词搜索」）：
// - 字段权重：标题 ×5、关键词 ×4、一句话说明 ×2、分类名 ×1；另一种语言的标题和关键词按一半计分（×2.5、×2）
// - 规范化 + 同义词展开 + 中文两字切片：查询拆成若干「单元」，每个单元有若干候选写法（同义词），
//   某字段的得分 = 被命中的单元比例；整段连续命中再加 0.3，与某个关键词完全相同再加 0.2
// - 英文按单词前缀匹配（输入 del 能搜到 delete），中文按子串匹配
// - 数字当作次数：「删除3行」把带 {n} 变体的条目排前，并返回要高亮的变体和值
// - 前面都没有结果时用 Fuse.js 对英文字段模糊匹配兜底（处理 dlete 这类拼写错误）
// - 同分时依次比较：已收藏、常用等级（基础 > 常用 > 进阶）、最近使用
import Fuse from 'fuse.js';
import type { Entry } from '../content/types';
import { hasCJK, normalizeText } from './normalize';
import type { SearchContext, SearchResult } from './types';

const LEVEL_RANK = { basic: 0, common: 1, advanced: 2 } as const;

const WEIGHT = { title: 5, keywords: 4, summary: 2, categories: 1, altTitle: 2.5, altKeywords: 2 } as const;
const CONTIGUOUS_BONUS = 0.3;
const EXACT_BONUS = 0.2;
/** 带 {n} 变体的条目在查询含数字时的加分 */
const COUNT_BONUS = 2;
/** 低于这个总分的不算结果 */
const MIN_SCORE = 2;

// ---------------------------------------------------------------------------
// 查询预处理
// ---------------------------------------------------------------------------

/** 查询里的一个单元：命中任意一个候选写法就算命中 */
export interface QueryUnit {
  alts: string[];
}

export interface PreparedQuery {
  units: QueryUnit[];
  /** 整段查询（及同义词替换后的各种写法），去掉空格，用于「连续命中」加分 */
  phrases: string[];
  /** 查询里的数字（当作次数） */
  numbers: string[];
}

interface SynonymIndex {
  /** 同义词 → 所在的组 */
  groupOf: Map<string, string[]>;
  /** 所有中文同义词，长的在前，用于在中文串里最长匹配 */
  cjkWords: string[];
}

const synonymCache = new WeakMap<string[][], SynonymIndex>();

function synonymIndex(synonyms: string[][]): SynonymIndex {
  let idx = synonymCache.get(synonyms);
  if (!idx) {
    const groupOf = new Map<string, string[]>();
    for (const group of synonyms) {
      const norm = group.map((w) => normalizeText(w).replace(/\s+/g, ''));
      for (const w of norm) if (!groupOf.has(w)) groupOf.set(w, norm);
    }
    const cjkWords = [...groupOf.keys()].filter(hasCJK).sort((a, b) => b.length - a.length);
    idx = { groupOf, cjkWords };
    synonymCache.set(synonyms, idx);
  }
  return idx;
}

/** 中文相邻两字切片（单字时就是它自己） */
function bigrams(run: string): string[] {
  if (run.length === 1) return [run];
  const out: string[] = [];
  for (let i = 0; i + 1 < run.length; i++) out.push(run.slice(i, i + 2));
  return out;
}

export function prepareQuery(query: string, synonyms: string[][]): PreparedQuery {
  const syn = synonymIndex(synonyms);
  let text = normalizeText(query);
  const numbers = text.match(/\d+/g) ?? [];
  // 查询里除了数字还有别的内容时，数字只当作次数，不参与文字匹配
  if (numbers.length && /[^\d\s]/.test(text)) text = normalizeText(text.replace(/\d+/g, ' '));
  else numbers.length = 0;

  const units: QueryUnit[] = [];
  /** 每段的候选写法，用于拼出整段的各种写法 */
  const segments: string[][] = [];
  const parts = text.match(/[㐀-鿿豈-﫿]+|[a-z0-9]+|[^\s㐀-鿿豈-﫿a-z0-9]+/g) ?? [];
  for (const part of parts) {
    if (!hasCJK(part)) {
      // 单个英文字母（如 d3w 里的 d、w）几乎能前缀匹配任何单词，只在查询只有它一个时才用
      if (part.length === 1 && parts.length > 1) continue;
      const group = syn.groupOf.get(part);
      units.push({ alts: group ?? [part] });
      segments.push(group ?? [part]);
      continue;
    }
    // 中文：先在串里找同义词（最长匹配），其余部分按两字切片
    let plain = '';
    const flush = () => {
      if (!plain) return;
      for (const b of bigrams(plain)) units.push({ alts: [b] });
      segments.push([plain]);
      plain = '';
    };
    for (let i = 0; i < part.length; ) {
      const w = syn.cjkWords.find((x) => part.startsWith(x, i));
      if (w) {
        flush();
        const group = syn.groupOf.get(w)!;
        units.push({ alts: group });
        segments.push(group);
        i += w.length;
      } else {
        plain += part[i];
        i++;
      }
    }
    flush();
  }

  // 整段的各种写法（同义词逐段替换），最多 40 种
  let phrases = [''];
  for (const seg of segments) {
    const next: string[] = [];
    for (const p of phrases) for (const alt of seg) if (next.length < 40) next.push(p + alt);
    phrases = next;
  }
  return { units, phrases: phrases.filter((p) => p.length >= 2), numbers };
}

// ---------------------------------------------------------------------------
// 字段打分
// ---------------------------------------------------------------------------

/** 规范化后的字段：flat 去掉空格（中文子串匹配用），spaced 保留空格（英文单词前缀匹配用） */
interface Field {
  flat: string;
  spaced: string;
  /** 逐项（如每个关键词）的规范化写法，用于完全相同加分 */
  items: string[];
}

function makeField(values: string[]): Field {
  const items = values.map((v) => normalizeText(v));
  const spaced = items.join(' | ');
  return { flat: spaced.replace(/\s+/g, ''), spaced, items: items.map((v) => v.replace(/\s+/g, '')) };
}

interface EntryFields {
  title: Field;
  keywords: Field;
  summary: Field;
  altTitle: Field;
  altKeywords: Field;
}

const fieldCache = new WeakMap<Entry, EntryFields>();

function fieldsOf(entry: Entry): EntryFields {
  let f = fieldCache.get(entry);
  if (!f) {
    f = {
      title: makeField([entry.title]),
      keywords: makeField(entry.keywords),
      summary: makeField([entry.summary]),
      altTitle: makeField(entry.alt.title),
      altKeywords: makeField(entry.alt.keywords),
    };
    fieldCache.set(entry, f);
  }
  return f;
}

const wordRe = new Map<string, RegExp>();
function containsAlt(field: Field, alt: string): boolean {
  if (hasCJK(alt) || !/^[a-z0-9]+$/.test(alt)) return field.flat.includes(alt);
  // 英文：某个单词以它开头
  let re = wordRe.get(alt);
  if (!re) {
    re = new RegExp(`(^|[^a-z0-9])${alt}`);
    wordRe.set(alt, re);
  }
  return re.test(field.spaced);
}

export function fieldScore(q: PreparedQuery, field: Field): number {
  if (!q.units.length || !field.flat) return 0;
  const hit = q.units.filter((u) => u.alts.some((a) => containsAlt(field, a))).length;
  if (!hit) return 0;
  let score = hit / q.units.length;
  if (q.phrases.some((p) => field.flat.includes(p))) score += CONTIGUOUS_BONUS;
  if (q.phrases.some((p) => field.items.includes(p))) score += EXACT_BONUS;
  return score;
}

export function scoreEntry(entry: Entry, query: string | PreparedQuery, ctx: SearchContext): number {
  const q = typeof query === 'string' ? prepareQuery(query, ctx.bundle.synonyms) : query;
  const f = fieldsOf(entry);
  const cats = makeField(entry.categories.map((id) => ctx.bundle.categories.find((c) => c.id === id)?.name ?? ''));
  return (
    WEIGHT.title * fieldScore(q, f.title) +
    WEIGHT.keywords * fieldScore(q, f.keywords) +
    WEIGHT.summary * fieldScore(q, f.summary) +
    WEIGHT.categories * fieldScore(q, cats) +
    WEIGHT.altTitle * fieldScore(q, f.altTitle) +
    WEIGHT.altKeywords * fieldScore(q, f.altKeywords)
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

/** 查询含数字时，找条目里带 {n} 的变体：优先说明文字与查询最接近的那个 */
function countVariant(entry: Entry, q: PreparedQuery): Entry['variants'][number] | undefined {
  let best: Entry['variants'][number] | undefined;
  let bestScore = -1;
  for (const v of entry.variants) {
    if (v.ref || !v.keys.includes('{n}')) continue;
    const s = fieldScore(q, makeField([v.text]));
    if (s > bestScore) {
      best = v;
      bestScore = s;
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Fuse.js 拼写容错
// ---------------------------------------------------------------------------

const fuseCache = new WeakMap<Entry[], Fuse<{ entry: Entry; title: string[]; keywords: string[] }>>();

function fuzzy(query: string, ctx: SearchContext): SearchResult[] {
  const entries = ctx.bundle.entries;
  let fuse = fuseCache.get(entries);
  if (!fuse) {
    // 英文字段：英文界面是当前语言，中文界面是另一种语言
    const english = (e: Entry) =>
      ctx.bundle.locale === 'en' ? { title: [e.title], keywords: e.keywords } : { title: e.alt.title, keywords: e.alt.keywords };
    fuse = new Fuse(
      entries.map((entry) => ({ entry, ...english(entry) })),
      { keys: [{ name: 'title', weight: 5 }, { name: 'keywords', weight: 4 }], threshold: 0.4, ignoreLocation: true, includeScore: true },
    );
    fuseCache.set(entries, fuse);
  }
  return fuse
    .search(query)
    .filter((r) => !(ctx.hideAdvanced && r.item.entry.level === 'advanced'))
    .map((r) => ({ entry: r.item.entry, score: round((1 - (r.score ?? 1)) * MIN_SCORE), via: 'keyword' as const }));
}

const round = (x: number) => Math.round(x * 100) / 100;

export function keywordSearch(query: string, ctx: SearchContext): SearchResult[] {
  const q = prepareQuery(query, ctx.bundle.synonyms);
  const results: SearchResult[] = [];
  if (q.units.length) {
    for (const entry of ctx.bundle.entries) {
      if (ctx.hideAdvanced && entry.level === 'advanced') continue;
      let score = scoreEntry(entry, q, ctx);
      if (score < MIN_SCORE) continue;
      const result: SearchResult = { entry, score, via: 'keyword' };
      if (q.numbers.length) {
        const v = countVariant(entry, q);
        if (v) {
          score += COUNT_BONUS;
          Object.assign(result, { score, variantId: v.id, values: { n: q.numbers[0] } });
        }
      }
      result.score = round(score);
      results.push(result);
    }
  }
  if (!results.length && !hasCJK(query) && /[a-z]{3,}/i.test(query)) return fuzzy(normalizeText(query), ctx).sort(byScore(ctx));
  return results.sort(byScore(ctx));
}

const byScore = (ctx: SearchContext) => (a: SearchResult, b: SearchResult) => b.score - a.score || tieBreak(a.entry, b.entry, ctx);

