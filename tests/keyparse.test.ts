import { describe, expect, it } from 'vitest';
import { matchExact, matchTemplate } from '../src/search/keyparse';
import { zhBundle } from './helpers';

describe('模板匹配', () => {
  it('{n}dd 匹配 5dd', () => expect(matchTemplate('{n}dd', '5dd')).toEqual({ n: '5' }));
  it('"{reg}yy 匹配 "ayy', () => expect(matchTemplate('"{reg}yy', '"ayy')).toEqual({ reg: 'a' }));
  it('区分大小写', () => expect(matchTemplate('dG', 'dg')).toBeNull());
  it('Ctrl 写法统一后匹配', () => expect(matchTemplate('<C-v>', 'Ctrl+v')).toEqual({}));
});

describe('精确匹配条目', () => {
  it('dG → 删除到文件末尾', () => expect(matchExact(zhBundle, 'dG')[0].entryId).toBe('delete.to-file-end'));
  it('5dd → 变体，占位符替换', () => {
    const m = matchExact(zhBundle, '5dd')[0];
    expect(m.entryId).toBe('delete.line');
    expect(m.text).toBe('从当前行开始删除 5 行');
  });
  it('3yy → 复制 3 行', () => expect(matchExact(zhBundle, '3yy')[0].variantId).toBe('count'));
});

// 方案文档「搜索设计」的示例与 M3 额外用例。由「搜索与反查」模块实现后改成真正的断言。
describe.todo('普通模式语法解析：d3w、ci"、"ayy、gUiw、>ip、5j、dq（未识别）');
describe.todo('命令行解析：:%s/foo/bar/gc、:1,10d、:\'<,\'>normal A;、:vs、:set nu');
