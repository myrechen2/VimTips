// 内容构建：校验 content/ 下的 YAML 并合并成每种语言一个 JSON 包（src/generated/content-<语言>.json）。
// 任一校验失败即退出码 1，构建失败。用法：npm run content
import { readFileSync, readdirSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';
import {
  categoryTextSchema,
  entrySchema,
  entryTextSchema,
  type EntryDef,
  type EntryText,
} from '../src/content/schema';
import { LOCALES, type ContentBundle, type Entry, type Grammar, type GrammarItem, type Locale } from '../src/content/types';
import { matchTemplate } from '../src/search/keyparse';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const contentDir = join(root, 'content');
const outDir = join(root, 'src', 'generated');

const errors: string[] = [];
const err = (file: string, msg: string) => errors.push(`${file}: ${msg}`);

function load(file: string): unknown {
  try {
    return parseYaml(readFileSync(file, 'utf8'));
  } catch (e) {
    err(rel(file), `YAML 解析失败：${(e as Error).message}`);
    return undefined;
  }
}
const rel = (f: string) => f.slice(root.length + 1);

function check<T>(schema: z.ZodType<T>, data: unknown, file: string, where = ''): T | undefined {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  for (const issue of r.error.issues) err(rel(file), `${where}${issue.path.join('.')}: ${issue.message}`);
  return undefined;
}

/** 这些文件不是条目文字 */
const SPECIAL = new Set(['categories', 'grammar', 'formula', 'synonyms']);

// ---------- 语言无关部分 ----------
const categoryIds = check(z.array(z.string()), load(join(contentDir, 'categories.yaml')), join(contentDir, 'categories.yaml')) ?? [];

const grammarItem = z.object({
  key: z.string(),
  arg: z.enum(['char', 'reg', 'mark', 'pattern']).optional(),
  linewise: z.boolean().optional(),
  enters: z.enum(['insert', 'replace', 'visual', 'visual-line', 'visual-block', 'normal']).optional(),
});
const exItem = z.object({
  name: z.string(),
  abbr: z.string(),
  range: z.enum(['line', 'all']).optional(),
  arg: z.enum(['sub', 'global', 'regcount', 'address', 'keys', 'register', 'shell', 'file', 'number', 'options', 'text']).optional(),
  bang: z.boolean().optional(),
  type: z.enum(['bool', 'number', 'string']).optional(),
});
const grammarSchema = z.object({
  operators: z.array(grammarItem),
  motions: z.array(grammarItem),
  textobjects: z.array(grammarItem),
  normal: z.array(grammarItem),
  insert: z.array(grammarItem).default([]),
  ex: z.array(exItem),
  options: z.array(exItem),
  flags: z.array(grammarItem),
  regex: z.array(grammarItem),
});
const grammarFile = join(contentDir, 'grammar.yaml');
const grammarDef = check(grammarSchema, load(grammarFile), grammarFile);
for (const c of grammarDef?.ex ?? []) {
  if (!c.name.startsWith(c.abbr)) err(rel(grammarFile), `ex.${c.name}: 缩写 ${c.abbr} 必须是完整名的前缀`);
  // 最短缩写规则下，输入这个缩写只能命中它自己
  for (const d of grammarDef?.ex ?? []) {
    if (d !== c && d.name.startsWith(c.abbr) && c.abbr.startsWith(d.abbr)) err(rel(grammarFile), `ex.${c.name}: 输入 ${c.abbr} 同时命中 ${d.name}`);
  }
}
if (grammarDef) {
  for (const s of ['operators', 'motions', 'textobjects', 'normal', 'insert', 'flags', 'regex'] as const) {
    const keys = grammarDef[s].map((i) => i.key);
    for (const k of keys.filter((k, i) => keys.indexOf(k) !== i)) err(rel(grammarFile), `${s}: 按键 ${k} 重复`);
  }
}

const formulaFile = join(contentDir, 'formula.yaml');
const formulaDef = check(
  z.object({ matrix: z.object({ operators: z.array(z.string()), ranges: z.array(z.string()) }) }),
  load(formulaFile),
  formulaFile,
);

const entries: EntryDef[] = [];
const entryFiles = readdirSync(join(contentDir, 'entries')).filter((f) => f.endsWith('.yaml')).sort();
for (const f of entryFiles) {
  const file = join(contentDir, 'entries', f);
  const list = check(z.array(entrySchema), load(file), file);
  if (list) entries.push(...list);
}

const ids = new Set<string>();
for (const e of entries) {
  if (ids.has(e.id)) err('content/entries', `条目 id 重复：${e.id}`);
  ids.add(e.id);
}
for (const e of entries) {
  for (const c of e.categories) if (!categoryIds.includes(c)) err('content/entries', `${e.id}: 分类 ${c} 不存在`);
  for (const r of e.related ?? []) if (!ids.has(r)) err('content/entries', `${e.id}: related 指向不存在的条目 ${r}`);
  for (const v of e.variants ?? []) {
    if (v.ref && !ids.has(v.ref)) err('content/entries', `${e.id}.${v.id}: ref 指向不存在的条目 ${v.ref}`);
    if (v.example && !matchTemplate(v.keys, v.example)) err('content/entries', `${e.id}.${v.id}: 示例 ${v.example} 与模板 ${v.keys} 不符`);
  }
  const vids = (e.variants ?? []).map((v) => v.id);
  if (new Set(vids).size !== vids.length) err('content/entries', `${e.id}: 变体 id 重复`);
}

// ---------- 每种语言的文字 ----------
type Texts = {
  categories: Record<string, z.infer<typeof categoryTextSchema>>;
  entries: Record<string, EntryText>;
  grammar: Record<string, Record<string, Record<string, string>> | Record<string, string>>;
  formula: { title: string; sections: { heading: string; body: string }[] };
  synonyms: string[][];
};

function loadTexts(locale: Locale): Texts {
  const dir = join(contentDir, 'locales', locale);
  const f = (n: string) => join(dir, `${n}.yaml`);
  const categories = check(z.record(z.string(), categoryTextSchema), load(f('categories')), f('categories')) ?? {};
  const grammar = (check(z.record(z.string(), z.record(z.string(), z.any())), load(f('grammar')), f('grammar')) ?? {}) as Texts['grammar'];
  const formula = check(
    z.object({ title: z.string(), sections: z.array(z.object({ heading: z.string(), body: z.string() })) }),
    load(f('formula')),
    f('formula'),
  ) ?? { title: '', sections: [] };
  const synonyms = check(z.array(z.array(z.string()).min(2)), load(f('synonyms')), f('synonyms')) ?? [];

  const texts: Record<string, EntryText> = {};
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.yaml')).sort()) {
    if (SPECIAL.has(basename(name, '.yaml'))) continue;
    const file = join(dir, name);
    const data = check(z.record(z.string(), entryTextSchema), load(file), file) ?? {};
    for (const [id, t] of Object.entries(data)) {
      if (texts[id]) err(rel(file), `${id} 的文字重复定义`);
      if (!ids.has(id)) err(rel(file), `${id} 没有对应的条目（content/entries）`);
      texts[id] = t;
    }
  }

  for (const c of categoryIds) if (!categories[c]) err(`content/locales/${locale}/categories.yaml`, `缺少分类 ${c} 的名称`);
  for (const e of entries) {
    const t = texts[e.id];
    if (!t) {
      err(`content/locales/${locale}`, `${e.id} 缺少 title 和 summary`);
      continue;
    }
    for (const v of e.variants ?? []) {
      if (!v.ref && !t.variants?.[v.id]) err(`content/locales/${locale}`, `${e.id}: 变体 ${v.id} 没有文字`);
    }
    // 示例必须能被按键解析：与条目自己的主按键或变体模板一致
    for (const ex of t.examples ?? []) {
      const templates = [...e.keys, ...(e.variants ?? []).map((v) => v.keys)];
      if (!templates.some((tpl) => matchTemplate(tpl, ex.keys))) {
        err(`content/locales/${locale}`, `${e.id}: 示例 ${ex.keys} 与条目的按键不符`);
      }
    }
  }
  // 语法词典每一项都要有文字
  if (grammarDef) {
    const sections = ['operators', 'motions', 'textobjects', 'normal', 'insert', 'flags', 'regex'] as const;
    for (const s of sections) {
      for (const item of grammarDef[s]) {
        if (!(grammar[s] as Record<string, unknown> | undefined)?.[item.key]) err(`content/locales/${locale}/grammar.yaml`, `${s}.${item.key} 缺少文字`);
      }
    }
    for (const s of ['ex', 'options'] as const) {
      for (const item of grammarDef[s]) {
        if (!(grammar[s] as Record<string, unknown> | undefined)?.[item.name]) err(`content/locales/${locale}/grammar.yaml`, `${s}.${item.name} 缺少文字`);
      }
    }
  }
  return { categories, entries: texts, grammar, formula, synonyms };
}

const allTexts = Object.fromEntries(LOCALES.map((l) => [l, loadTexts(l)])) as Record<Locale, Texts>;

function buildGrammar(t: Texts): Grammar {
  const g = t.grammar as Record<string, Record<string, Record<string, string>>>;
  const items = (s: keyof Grammar & string, list: { key: string }[]): GrammarItem[] =>
    list.map((i) => ({ ...i, text: g[s]?.[i.key] ?? {} })) as GrammarItem[];
  const d = grammarDef!;
  return {
    operators: items('operators', d.operators),
    motions: items('motions', d.motions),
    textobjects: items('textobjects', d.textobjects),
    normal: items('normal', d.normal),
    insert: items('insert', d.insert),
    flags: items('flags', d.flags),
    regex: items('regex', d.regex),
    ex: d.ex.map((c) => ({ ...c, text: g.ex?.[c.name] ?? {} })),
    options: d.options.map((c) => ({ ...c, text: g.options?.[c.name] ?? {} })),
    phrases: (t.grammar.phrases ?? {}) as Record<string, string>,
  };
}

function buildBundle(locale: Locale): ContentBundle {
  const t = allTexts[locale];
  const others = LOCALES.filter((l) => l !== locale);
  const out: Entry[] = entries.map((e) => {
    const x = t.entries[e.id];
    return {
      id: e.id,
      categories: e.categories,
      mode: e.mode,
      level: e.level,
      keys: e.keys,
      variants: (e.variants ?? []).map((v) => ({
        ...v,
        text: x.variants?.[v.id] ?? (v.ref ? (t.entries[v.ref]?.title ?? '') : ''),
      })),
      related: e.related ?? [],
      grammar: e.grammar,
      title: x.title,
      summary: x.summary,
      keywords: x.keywords ?? [],
      examples: x.examples ?? [],
      origin: x.origin ?? [],
      details: x.details,
      pitfalls: x.pitfalls ?? [],
      alt: {
        title: others.map((l) => allTexts[l].entries[e.id]?.title ?? ''),
        keywords: others.flatMap((l) => allTexts[l].entries[e.id]?.keywords ?? []),
      },
    };
  });
  return {
    locale,
    categories: categoryIds.map((id, order) => ({ id, order, ...(t.categories[id] ?? { name: id, desc: '' }) })),
    entries: out,
    grammar: buildGrammar(t),
    synonyms: t.synonyms,
    formula: { ...t.formula, matrix: formulaDef?.matrix ?? { operators: [], ranges: [] } },
  };
}

if (errors.length) {
  console.error(`内容校验失败（${errors.length} 处）：`);
  for (const e of errors) console.error(`  ✗ ${e}`);
  process.exit(1);
}

if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });
for (const l of LOCALES) {
  const bundle = buildBundle(l);
  writeFileSync(join(outDir, `content-${l}.json`), JSON.stringify(bundle));
}
console.log(`内容校验通过：${entries.length} 条条目，${categoryIds.length} 个分类，语言 ${LOCALES.join(' / ')}`);
