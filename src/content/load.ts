// 按语言加载内容包（构建时生成的 JSON，随程序打包），以及解析用户的 user-entries.yaml。
import { LineCounter, parseDocument, isNode, type Node as YamlNode } from 'yaml';
import { userEntriesSchema, type UserEntryDef } from './schema';
import { LOCALES, type ContentBundle, type Entry, type Locale } from './types';

const loaders: Record<Locale, () => Promise<{ default: unknown }>> = {
  'zh-CN': () => import('../generated/content-zh-CN.json'),
  en: () => import('../generated/content-en.json'),
};

export async function loadBundle(locale: Locale): Promise<ContentBundle> {
  const mod = await loaders[locale]();
  return mod.default as ContentBundle;
}

export interface UserEntryError {
  /** 从 1 开始的行号；无法定位时为 0 */
  line: number;
  message: string;
}

export interface UserEntriesResult {
  entries: Entry[];
  errors: UserEntryError[];
}

type Localized<T> = T | Record<string, T>;

/** 文字可以是字符串（只一种语言）或 {zh-CN, en}。缺失回退：当前语言 → en → zh-CN → 任意一种 */
export function pickLocalized<T>(v: Localized<T> | undefined, locale: Locale): T | undefined {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== 'object' || Array.isArray(v)) return v as T;
  const rec = v as Record<string, T>;
  for (const l of [locale, 'en', 'zh-CN']) if (rec[l] !== undefined) return rec[l];
  return Object.values(rec)[0];
}

/** 其他语言的文字（只在写成 {zh-CN, en} 时才有），供搜索按一半计分 */
function otherLocales<T>(v: Localized<T> | undefined, locale: Locale): T[] {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return [];
  const rec = v as Record<string, T>;
  return LOCALES.filter((l) => l !== locale && rec[l] !== undefined).map((l) => rec[l]);
}

function toEntry(d: UserEntryDef, locale: Locale): Entry {
  return {
    id: d.id,
    categories: d.categories,
    mode: d.mode,
    level: d.level,
    keys: d.keys,
    variants: (d.variants ?? []).map((v) => ({
      id: v.id,
      keys: v.keys,
      example: v.example,
      ref: v.ref,
      text: pickLocalized(v.text, locale) ?? v.keys,
    })),
    related: d.related ?? [],
    grammar: d.grammar,
    title: pickLocalized(d.title, locale) ?? d.id,
    summary: pickLocalized(d.summary, locale) ?? '',
    keywords: pickLocalized(d.keywords, locale) ?? [],
    examples: d.examples ?? [],
    origin: [],
    details: pickLocalized(d.details, locale),
    pitfalls: pickLocalized(d.pitfalls, locale) ?? [],
    alt: {
      title: otherLocales(d.title, locale),
      keywords: otherLocales(d.keywords, locale).flat(),
    },
    user: true,
  };
}

/**
 * 解析并校验 user-entries.yaml（schema 见 src/content/schema.ts 的 userEntriesSchema）。
 * 出错时给出行号；一条条目出错只跳过这一条，其余条目照常加载，内置内容不受影响。
 * `builtinIds` 用来检查 id 与内置条目重复、related 指向不存在的条目。
 */
export function parseUserEntries(text: string | null, locale: Locale, builtinIds: Iterable<string> = []): UserEntriesResult {
  if (!text || !text.trim()) return { entries: [], errors: [] };
  const lineCounter = new LineCounter();
  const doc = parseDocument(text, { lineCounter, prettyErrors: false });
  const lineOf = (offset: number | undefined) => (offset === undefined ? 0 : lineCounter.linePos(offset).line);

  if (doc.errors.length) {
    return { entries: [], errors: doc.errors.map((e) => ({ line: e.linePos?.[0].line ?? lineOf(e.pos[0]), message: e.message.split('\n')[0] })) };
  }

  const data = doc.toJS() as unknown;
  if (data === null || data === undefined) return { entries: [], errors: [] };
  if (!Array.isArray(data)) {
    return { entries: [], errors: [{ line: 1, message: 'expected a list of entries (each item starts with "- id: user.xxx")' }] };
  }

  /** 按路径找到 YAML 节点的行号；找不到时退回到上一级 */
  const lineAt = (path: readonly PropertyKey[]): number => {
    for (let n = path.length; n >= 0; n--) {
      const node = doc.getIn(path.slice(0, n) as unknown[], true);
      if (isNode(node) && (node as YamlNode).range) return lineOf((node as YamlNode).range![0]);
    }
    return 0;
  };

  const errors: UserEntryError[] = [];
  const good: UserEntryDef[] = [];
  const known = new Set(builtinIds);
  const seen = new Set<string>();

  data.forEach((item, i) => {
    const r = userEntriesSchema.element.safeParse(item);
    if (!r.success) {
      for (const issue of r.error.issues) {
        const field = issue.path.length ? `${issue.path.map(String).join('.')}: ` : '';
        errors.push({ line: lineAt([i, ...issue.path]), message: `${field}${issue.message}` });
      }
      return;
    }
    const id = r.data.id;
    if (known.has(id) || seen.has(id)) {
      errors.push({ line: lineAt([i, 'id']), message: `id: duplicate id "${id}"` });
      return;
    }
    seen.add(id);
    good.push(r.data);
  });

  // related 允许指向内置条目或其他自定义条目
  for (const [i, d] of good.entries()) {
    const bad = (d.related ?? []).filter((x) => !known.has(x) && !seen.has(x));
    if (bad.length) {
      const idx = data.findIndex((x) => (x as { id?: string })?.id === d.id);
      errors.push({ line: lineAt([idx, 'related']), message: `related: unknown id ${bad.map((b) => `"${b}"`).join(', ')}` });
      good[i] = { ...d, related: (d.related ?? []).filter((x) => !bad.includes(x)) };
    }
  }

  errors.sort((a, b) => a.line - b.line);
  return { entries: good.map((d) => toEntry(d, locale)), errors };
}

/** 内置内容包 + 自定义条目 */
export function mergeUserEntries(bundle: ContentBundle, user: Entry[]): ContentBundle {
  if (!user.length) return bundle;
  return { ...bundle, entries: [...bundle.entries, ...user] };
}
