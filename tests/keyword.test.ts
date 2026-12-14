import { describe, expect, it } from 'vitest';
import type { ContentBundle, Entry } from '../src/content/types';
import { keywordSearch, prepareQuery } from '../src/search/keyword';
import { ctx, zhBundle } from './helpers';

/** 手写的小内容包：只用于检验打分规则，不依赖内容模块的进度 */
function entry(id: string, p: Partial<Entry> & { title: string }): Entry {
  return {
    id,
    categories: ['delete'],
    mode: 'normal',
    level: 'common',
    keys: [id],
    variants: [],
    related: [],
    summary: '',
    keywords: [],
    examples: [],
    origin: [],
    pitfalls: [],
    alt: { title: [], keywords: [] },
    ...p,
  };
}

const fixture: ContentBundle = {
  ...zhBundle,
  entries: [
    entry('delete.line', {
      level: 'basic',
      title: '删除（剪切）当前行',
      summary: '删除光标所在的整行。',
      keywords: ['删除行', '删一行', '删除多行'],
      variants: [{ id: 'count', keys: '{n}dd', text: '从当前行开始删除 {n} 行' }],
      alt: { title: ['Delete (cut) the current line'], keywords: ['delete line', 'cut line'] },
    }),
    entry('delete.char', {
      level: 'basic',
      title: '删除光标处的字符',
      summary: '删掉一个字符。',
      keywords: ['删除字符'],
      variants: [{ id: 'count', keys: '{n}x', text: '删除 {n} 个字符' }],
      alt: { title: ['Delete the character under the cursor'], keywords: ['delete character'] },
    }),
    entry('copy.all', {
      categories: ['copy'],
      title: '复制全文',
      summary: '复制文件里的所有行。',
      keywords: ['复制全部', '全选复制'],
      alt: { title: ['Yank the whole file'], keywords: ['copy all', 'yank all'] },
    }),
    entry('copy.line', {
      categories: ['copy'],
      level: 'basic',
      title: '复制当前行',
      summary: '复制光标所在的整行。',
      keywords: ['复制行'],
      alt: { title: ['Yank the current line'], keywords: ['copy line', 'yank'] },
    }),
    entry('window.vsplit', {
      categories: ['window'],
      title: '左右分屏',
      summary: '把窗口分成左右两个。',
      keywords: ['竖向分屏', '分割窗口'],
      alt: { title: ['Split the window vertically'], keywords: ['vertical split'] },
    }),
    entry('macro.record', {
      categories: ['macro'],
      level: 'advanced',
      title: '录制宏',
      summary: '把一串操作录下来。',
      keywords: ['宏', '录制'],
      alt: { title: ['Record a macro'], keywords: ['macro', 'record'] },
    }),
  ],
};
const top = (q: string, extra = {}) => keywordSearch(q, ctx(fixture, extra)).map((r) => r.entry.id);

describe('查询预处理', () => {
  it('同义词作为一个单元，其余中文两字切片', () => {
    const q = prepareQuery('删掉多行', zhBundle.synonyms);
    expect(q.units.map((u) => u.alts[0])).toEqual(['删除', '多行']);
    expect(q.units[0].alts).toContain('删掉');
  });
  it('数字当作次数，不参与文字匹配', () => {
    const q = prepareQuery('删除3行', zhBundle.synonyms);
    expect(q.numbers).toEqual(['3']);
    expect(q.units.map((u) => u.alts[0])).toEqual(['删除', '行']);
  });
  it('只有数字时当作文字', () => expect(prepareQuery('80', zhBundle.synonyms).numbers).toEqual([]));
  it('同义词替换后的整段写法用于连续命中加分', () => expect(prepareQuery('删掉多行', zhBundle.synonyms).phrases).toContain('删除多行'));
});

describe('关键词打分', () => {
  it('标题和关键词命中', () => expect(top('删除多行')[0]).toBe('delete.line'));
  it('同义词：删掉一行', () => expect(top('删掉一行')[0]).toBe('delete.line'));
  it('同义词：拷贝全部', () => expect(top('拷贝全部')[0]).toBe('copy.all'));
  it('数字提示：删除3行把带 {n} 的变体排前并高亮', () => {
    const r = keywordSearch('删除3行', ctx(fixture));
    expect(r[0].entry.id).toBe('delete.line');
    expect(r[0].variantId).toBe('count');
    expect(r[0].values).toEqual({ n: '3' });
  });
  it('数字提示选说明最接近的条目：删除5个字符', () => {
    const r = keywordSearch('删除5个字符', ctx(fixture));
    expect(r[0].entry.id).toBe('delete.char');
    expect(r[0].values).toEqual({ n: '5' });
  });
  it('另一种语言的标题和关键词也能搜到', () => expect(top('vertical split')[0]).toBe('window.vsplit'));
  it('英文按单词前缀匹配', () => expect(top('verti')[0]).toBe('window.vsplit'));
  it('大小写和全角不影响', () => expect(top('ＹＡＮＫ')).toContain('copy.line'));
  it('拼写错误用模糊匹配兜底', () => expect(top('dlete')).toContain('delete.line'));
  it('中文没有结果时不做模糊匹配', () => expect(top('完全无关')).toEqual([]));
  it('隐藏进阶条目', () => {
    expect(top('宏')).toEqual(['macro.record']);
    expect(top('宏', { hideAdvanced: true })).toEqual([]);
  });
  it('单字母不参与匹配（d3w 这类按键不出关键词噪音）', () => expect(top('d3w')).toEqual([]));
});

describe('同分排序', () => {
  // 两个条目文字完全相同，只有等级和收藏不同
  const twins: ContentBundle = {
    ...fixture,
    entries: [entry('a.one', { title: '同名条目', level: 'advanced' }), entry('a.two', { title: '同名条目', level: 'basic' })],
  };
  const ids = (extra = {}) => keywordSearch('同名条目', ctx(twins, extra)).map((r) => r.entry.id);
  it('常用等级：基础在前', () => expect(ids()).toEqual(['a.two', 'a.one']));
  it('已收藏优先于等级', () => expect(ids({ favorites: new Set(['a.one']) })).toEqual(['a.one', 'a.two']));
  it('最近使用', () => {
    const same: ContentBundle = { ...twins, entries: twins.entries.map((e) => ({ ...e, level: 'common' as const })) };
    expect(keywordSearch('同名条目', ctx(same, { recent: ['a.two'] })).map((r) => r.entry.id)).toEqual(['a.two', 'a.one']);
  });
});
