import { describe, expect, it } from 'vitest';
import { search } from '../src/search';
import type { ContentBundle, Entry } from '../src/content/types';
import { ctx, enBundle, zhBundle } from './helpers';

describe('search 入口', () => {
  it('中文关键词', () => expect(search('删除多行', ctx()).results[0]?.entry.id).toBe('delete.line'));
  it('中文界面输入英文也能搜到', () => expect(search('yank', ctx(zhBundle)).results.map((r) => r.entry.id)).toContain('copy.line'));
  it('英文界面', () => expect(search('delete line', ctx(enBundle)).results[0]?.entry.id).toBe('delete.line'));
  it('dG 两种都做，精确匹配排第一', () => {
    const out = search('dG', ctx());
    expect(out.mode).toBe('both');
    expect(out.results[0].entry.id).toBe('delete.to-file-end');
    expect(out.parse?.units[0].chips.map((c) => c.text)).toEqual(['d', 'G']);
  });
  it('<C-v> 精确匹配可视块，并关联可视块多行插入', () => {
    const ids = search('Ctrl+v', ctx()).results.map((r) => r.entry.id);
    expect(ids[0]).toBe('modes.visual-block');
    expect(ids).toContain('visual.block-insert');
  });
  it('3yy 变体匹配并高亮', () => {
    const r = search('3yy', ctx()).results[0];
    expect(r.entry.id).toBe('copy.line');
    expect(r.variantId).toBe('count');
  });
  it('多条命令：整体精确匹配在前，每条命令的匹配在后', () => {
    // 只断言来源和分数，不依赖内容里有没有 gg 等其他条目
    const results = search('ggdG', ctx()).results;
    expect(results[0].entry.id).toBe('delete.all');
    expect(results[0].score).toBe(100);
    expect(results.find((r) => r.entry.id === 'delete.to-file-end')?.score).toBe(80);
  });
  it('命令行输入', () => {
    const out = search(':%s/foo/bar/gc', ctx());
    expect(out.mode).toBe('keys');
    expect(out.parse?.complete).toBe(true);
  });
  it('英文单词不当作按键', () => expect(search('split', ctx(enBundle)).mode).toBe('keyword'));
  it('强制按键模式', () => expect(search('dd', ctx(zhBundle, { forcedMode: 'keys' })).mode).toBe('keys'));
});

describe('语法匹配：解析出「操作符 + 范围」时找 grammar 字段相同的条目', () => {
  const bundle: ContentBundle = {
    ...zhBundle,
    entries: [
      ...zhBundle.entries,
      { ...zhBundle.entries[0], id: 'delete.word', keys: ['dw'], variants: [], related: [], grammar: { operator: 'd', range: 'w' } } as Entry,
    ],
  };
  it('d3w → 删除单词条目', () => expect(search('d3w', ctx(bundle)).results[0]?.entry.id).toBe('delete.word'));
});

// 方案文档 M2 验收：目标条目在前 3 名。条目 id 由内容模块决定，这里按按键找目标条目；
// 内容包里还没有目标条目的用例自动跳过，内容补齐后自动生效。
describe('M2 验收：目标条目在前 3 名', () => {
  const has = (e: Entry, keys: string[]) => [...e.keys, ...e.variants.map((v) => v.keys)].some((k) => keys.includes(k));
  const cases: [string, ContentBundle, string[]][] = [
    ['删除多行', zhBundle, ['dd', '{n}dd']],
    ['删除3行', zhBundle, ['{n}dd']],
    ['复制全部', zhBundle, ['ggyG', ':%y']],
    ['多行插入', zhBundle, ['<C-v>{motion}I{text}<Esc>']],
    ['跳到最后一行', zhBundle, ['G']],
    ['保存退出', zhBundle, [':wq', ':x', 'ZZ']],
    ['分屏', zhBundle, [':sp', ':split', ':vs', ':vsp', ':vsplit', '<C-w>s', '<C-w>v']],
    ['宏', zhBundle, ['q{reg}', '@{reg}']],
    ['delete line', enBundle, ['dd', '{n}dd']],
    ['yank', enBundle, ['yy', 'Y', '{n}yy', 'y{motion}']],
    ['split', enBundle, [':sp', ':split', ':vs', ':vsp', ':vsplit', '<C-w>s', '<C-w>v']],
  ];
  for (const [q, bundle, keys] of cases) {
    const present = bundle.entries.some((e) => has(e, keys));
    it.skipIf(!present)(`${bundle.locale} ${q}`, () => {
      const top3 = search(q, ctx(bundle)).results.slice(0, 3);
      expect(top3.some((r) => has(r.entry, keys))).toBe(true);
    });
  }
  it('删除3行 高亮 3dd', () => {
    const r = search('删除3行', ctx()).results[0];
    expect(r.entry.id).toBe('delete.line');
    expect(r.values).toEqual({ n: '3' });
  });
});
