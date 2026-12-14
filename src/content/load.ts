// 按语言加载内容包（构建时生成的 JSON，随程序打包）。
import type { ContentBundle, Entry, Locale } from './types';

const loaders: Record<Locale, () => Promise<{ default: unknown }>> = {
  'zh-CN': () => import('../generated/content-zh-CN.json'),
  en: () => import('../generated/content-en.json'),
};

export async function loadBundle(locale: Locale): Promise<ContentBundle> {
  const mod = await loaders[locale]();
  return mod.default as ContentBundle;
}

export interface UserEntriesResult {
  entries: Entry[];
  errors: { line: number; message: string }[];
}

/**
 * 解析并校验 user-entries.yaml（schema 见 src/content/schema.ts 的 userEntriesSchema）。
 *
 * TODO（收藏 / 最近使用 / 自定义条目模块，M4）：用 yaml 的 LineCounter 把错误映射到行号，
 * 文字为字符串或 {zh-CN, en}，转成 Entry 并带 user: true；失败时内置内容照常可用。
 */
export function parseUserEntries(text: string | null, locale: Locale): UserEntriesResult {
  void text;
  void locale;
  return { entries: [], errors: [] };
}
