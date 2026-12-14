import zh from '../src/generated/content-zh-CN.json';
import en from '../src/generated/content-en.json';
import type { ContentBundle } from '../src/content/types';
import type { SearchContext } from '../src/search/types';

export const zhBundle = zh as unknown as ContentBundle;
export const enBundle = en as unknown as ContentBundle;
export const ctx = (bundle: ContentBundle = zhBundle, extra: Partial<SearchContext> = {}): SearchContext => ({
  bundle,
  favorites: new Set(),
  recent: [],
  ...extra,
});
