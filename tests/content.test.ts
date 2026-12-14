import { describe, expect, it } from 'vitest';
import { enBundle, zhBundle } from './helpers';

describe('内容包', () => {
  it('两种语言条目一致', () => expect(zhBundle.entries.map((e) => e.id)).toEqual(enBundle.entries.map((e) => e.id)));
  it('17 个分类', () => expect(zhBundle.categories).toHaveLength(17));
  it('另一语言的标题用于搜索', () => expect(zhBundle.entries.find((e) => e.id === 'delete.line')?.alt.title[0]).toMatch(/Delete/));
});
