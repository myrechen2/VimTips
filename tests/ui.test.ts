// 前端界面模块（D）的纯逻辑测试：翻译文件、自定义条目解析、矩阵导航、组合公式、字母由来索引。
import { describe, expect, it } from 'vitest';
import zhUi from '../src/locales/zh-CN/ui.json';
import enUi from '../src/locales/en/ui.json';
import { parseUserEntries, mergeUserEntries, pickLocalized } from '../src/content/load';
import { gridMoveFromKey, moveInGrid, moveInList } from '../src/keyboard/grid';
import { buildMatrix, resolveCell } from '../src/stores/formula';
import { originIndex } from '../src/stores/origins';
import { zhBundle, enBundle } from './helpers';

function keys(o: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v as Record<string, unknown>, `${prefix}${k}.`) : [`${prefix}${k}`]));
}

describe('ui.json 翻译文件', () => {
  it('中英文的键完全一致', () => {
    expect(keys(enUi).sort()).toEqual(keys(zhUi).sort());
  });
  it('插值变量一致', () => {
    const vars = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
    const get = (o: unknown, k: string) => k.split('.').reduce<unknown>((x, p) => (x as Record<string, unknown>)[p], o) as string;
    for (const k of keys(zhUi)) expect(vars(get(enUi, k)), k).toEqual(vars(get(zhUi, k)));
  });
  it('没有空字符串', () => {
    const get = (o: unknown, k: string) => k.split('.').reduce<unknown>((x, p) => (x as Record<string, unknown>)[p], o) as string;
    for (const k of keys(zhUi)) {
      expect(get(zhUi, k), k).not.toBe('');
      expect(get(enUi, k), k).not.toBe('');
    }
  });
});

describe('自定义条目 user-entries.yaml', () => {
  const ok = `
- id: user.save-sudo
  categories: [file]
  mode: cmdline
  level: common
  keys: [":w !sudo tee %"]
  related: [delete.line]
  title: { zh-CN: 用 sudo 保存, en: Save with sudo }
  summary: 没有权限时保存
  keywords: { zh-CN: [无权限保存], en: [sudo save] }
`;

  it('解析成功并按语言取文字，缺的语言回退', () => {
    const zh = parseUserEntries(ok, 'zh-CN', zhBundle.entries.map((e) => e.id));
    expect(zh.errors).toEqual([]);
    expect(zh.entries).toHaveLength(1);
    const e = zh.entries[0];
    expect(e.user).toBe(true);
    expect(e.title).toBe('用 sudo 保存');
    expect(e.summary).toBe('没有权限时保存');
    expect(e.keywords).toEqual(['无权限保存']);
    expect(e.alt.title).toEqual(['Save with sudo']);
    expect(e.alt.keywords).toEqual(['sudo save']);

    const en = parseUserEntries(ok, 'en', enBundle.entries.map((e) => e.id));
    expect(en.entries[0].title).toBe('Save with sudo');
    // summary 只写了字符串：任何语言都用它
    expect(en.entries[0].summary).toBe('没有权限时保存');
  });

  it('空文件或 null 没有错误', () => {
    expect(parseUserEntries(null, 'zh-CN')).toEqual({ entries: [], errors: [] });
    expect(parseUserEntries('  \n# 只有注释\n', 'zh-CN')).toEqual({ entries: [], errors: [] });
  });

  it('YAML 语法错误报行号', () => {
    const r = parseUserEntries('- id: user.a\n  keys: [dd\n  title: x\n', 'zh-CN');
    expect(r.entries).toEqual([]);
    expect(r.errors.length).toBeGreaterThan(0);
    expect(r.errors[0].line).toBeGreaterThanOrEqual(2);
  });

  it('字段错误报到对应行，出错的条目跳过，其余照常加载', () => {
    const text = `- id: user.good
  categories: [file]
  mode: normal
  level: basic
  keys: [ZZ]
  title: 保存退出
  summary: 保存并退出
- id: user.bad
  categories: [file]
  mode: weird
  level: basic
  keys: [ZQ]
  title: 不保存退出
  summary: 直接退出
`;
    const r = parseUserEntries(text, 'zh-CN');
    expect(r.entries.map((e) => e.id)).toEqual(['user.good']);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].line).toBe(10);
    expect(r.errors[0].message).toMatch(/^mode:/);
  });

  it('id 不以 user. 开头、与内置重复、related 不存在都报错', () => {
    const text = `- id: delete.line
  categories: [delete]
  mode: normal
  level: basic
  keys: [dd]
  title: x
  summary: y
- id: user.x
  categories: [delete]
  mode: normal
  level: basic
  keys: [dd]
  related: [nope.nope]
  title: x
  summary: y
`;
    const r = parseUserEntries(text, 'zh-CN', ['delete.line']);
    expect(r.errors.map((e) => e.line)).toEqual([1, 13]);
    expect(r.entries.map((e) => e.id)).toEqual(['user.x']);
    expect(r.entries[0].related).toEqual([]);
  });

  it('不是列表时给出提示', () => {
    const r = parseUserEntries('id: user.a\n', 'zh-CN');
    expect(r.errors[0].line).toBe(1);
  });

  it('合并进内容包，不改动内置包', () => {
    const r = parseUserEntries(ok, 'zh-CN');
    const merged = mergeUserEntries(zhBundle, r.entries);
    expect(merged.entries.length).toBe(zhBundle.entries.length + 1);
    expect(mergeUserEntries(zhBundle, [])).toBe(zhBundle);
  });

  it('pickLocalized 回退顺序：当前语言 → en → zh-CN', () => {
    expect(pickLocalized({ en: 'a', 'zh-CN': 'b' }, 'zh-CN')).toBe('b');
    expect(pickLocalized({ 'zh-CN': 'b' }, 'en')).toBe('b');
    expect(pickLocalized({ en: 'a' }, 'zh-CN')).toBe('a');
    expect(pickLocalized('s', 'en')).toBe('s');
    expect(pickLocalized(undefined, 'en')).toBeUndefined();
  });
});

describe('键盘导航', () => {
  const ev = (key: string, mods: Partial<KeyboardEvent> = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, ...mods });
  it('方向键与 hjkl', () => {
    expect(gridMoveFromKey(ev('h'))).toBe('left');
    expect(gridMoveFromKey(ev('ArrowDown'))).toBe('down');
    expect(gridMoveFromKey(ev('$'))).toBe('end');
    expect(gridMoveFromKey(ev('G'))).toBe('bottom');
    expect(gridMoveFromKey(ev('x'))).toBeNull();
    expect(gridMoveFromKey(ev('j', { ctrlKey: true }))).toBeNull();
  });
  it('矩阵移动到边缘停住', () => {
    expect(moveInGrid({ row: 0, col: 0 }, 'left', 3, 8)).toEqual({ row: 0, col: 0 });
    expect(moveInGrid({ row: 0, col: 0 }, 'right', 3, 8)).toEqual({ row: 0, col: 1 });
    expect(moveInGrid({ row: 2, col: 7 }, 'down', 3, 8)).toEqual({ row: 2, col: 7 });
    expect(moveInGrid({ row: 1, col: 3 }, 'end', 3, 8)).toEqual({ row: 1, col: 7 });
    expect(moveInGrid({ row: 1, col: 3 }, 'top', 3, 8)).toEqual({ row: 0, col: 3 });
    expect(moveInGrid({ row: 9, col: 9 }, 'home', 3, 8)).toEqual({ row: 2, col: 0 });
  });
  it('列表移动', () => {
    expect(moveInList(0, -1, 5)).toBe(0);
    expect(moveInList(3, 10, 5)).toBe(4);
    expect(moveInList(0, 1, 0)).toBe(0);
  });
});

describe('组合公式矩阵', () => {
  it('行列与公式定义一致', () => {
    const m = buildMatrix(zhBundle);
    expect(m.length).toBe(zhBundle.formula.matrix.operators.length);
    expect(m[0].length).toBe(zhBundle.formula.matrix.ranges.length);
    expect(m[0][0].keys).toBe(zhBundle.formula.matrix.operators[0] + zhBundle.formula.matrix.ranges[0]);
  });
  it('dG 对应「删除到文件末尾」', () => {
    const c = resolveCell(zhBundle, 'd', 'G');
    expect(c.entry?.id).toBe('delete.to-file-end');
    expect(c.text).toBe(c.entry?.title);
  });
  it('没有条目的组合不编造含义', () => {
    const c = resolveCell(zhBundle, 'q', 'zz-not-a-range');
    expect(c.entry).toBeUndefined();
    expect(c.text).toBe('');
  });
});

describe('字母由来索引', () => {
  it('汇总所有条目的字母由来，并能回到条目', () => {
    const list = originIndex(zhBundle);
    const total = zhBundle.entries.reduce((n, e) => n + e.origin.length, 0);
    expect(list.length).toBeGreaterThan(0);
    expect(list.length).toBeLessThanOrEqual(total);
    const ids = new Set(zhBundle.entries.map((e) => e.id));
    for (const o of list) expect(ids.has(o.entryId)).toBe(true);
    expect(originIndex(zhBundle)).toBe(list);
  });
});
